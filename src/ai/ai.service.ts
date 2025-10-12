import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { DatabaseService } from '../database/database.service';
import type { Report, Comment } from '@prisma/client';

interface ReportWithComments extends Report {
  comments: Comment[];
}

interface LocationRisk {
  city: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  reportCount: number;
  criticalAreas: string[];
  recommendations: string[];
}

interface CategoryInsight {
  category: string;
  count: number;
  trend: 'INCREASING' | 'STABLE' | 'DECREASING';
  topLocations: string[];
  urgencyLevel: 'LOW' | 'MEDIUM' | 'HIGH';
}

interface DangerousArea {
  location: string;
  city: string;
  riskScore: number;
  incidentCount: number;
  primaryCategories: string[];
  warning: string;
  avoidanceRecommendation: string;
}

interface Prediction {
  timeframe: string;
  category: string;
  location: string;
  likelihood: 'LOW' | 'MEDIUM' | 'HIGH';
  reasoning: string;
  preventiveMeasures: string[];
}

interface Analysis {
  overallRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  analysis: string;
  generalRecommendations: string[];
  dangerousAreas: DangerousArea[];
  locationRisks: LocationRisk[];
  categoryInsights: CategoryInsight[];
  safetyTips: string[];
  trendAnalysis: string;
  predictions: Prediction[];
  reportSummary: {
    totalReports: number;
    categoryCounts: Record<string, number>;
    highPriorityReports: number;
    timeRange: {
      oldest: Date;
      newest: Date;
    };
  };
  timestamp: Date;
}

@Injectable()
export class AiService {
  private genAI: GoogleGenerativeAI;

  constructor(
    private configService: ConfigService,
    private database: DatabaseService,
  ) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }
    this.genAI = new GoogleGenerativeAI(apiKey);
  }

  async analyze(konfident?: boolean, city?: string): Promise<Analysis> {
    try {
      const whereClause: any = {};
      if (konfident !== undefined) {
        whereClause.konfident = konfident;
      }
      if (city) {
        whereClause.city = city;
      }
      
      const reports = await this.database.report.findMany({
        where: whereClause,
        include: {
          comments: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 50,
      });

      if (reports.length === 0) {
        return {
          overallRisk: 'LOW',
          analysis: 'Brak dostępnych zgłoszeń do analizy.',
          generalRecommendations: ['Kontynuuj monitorowanie nowych zgłoszeń.'],
          dangerousAreas: [],
          locationRisks: [],
          categoryInsights: [],
          safetyTips: ['Bądź czujny w nieznanych okolicach', 'Zgłaszaj podejrzane działania'],
          trendAnalysis: 'Niewystarczające dane do analizy trendów.',
          predictions: [],
          reportSummary: {
            totalReports: 0,
            categoryCounts: {},
            highPriorityReports: 0,
            timeRange: {
              oldest: new Date(),
              newest: new Date(),
            },
          },
          timestamp: new Date(),
        };
      }

      const analysisData = this.prepareAnalysisData(reports);
      
      const isKonfidentAnalysis = Boolean(reports[0].konfident);

      const model = this.genAI.getGenerativeModel({ model: 'models/gemini-2.0-flash' });

      const prompt = this.buildAnalysisPrompt(analysisData, false, isKonfidentAnalysis);

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const aiAnalysis = response.text();

      return this.parseAiResponse(aiAnalysis, analysisData);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        `Failed to analyze risk: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  private prepareAnalysisData(reports: ReportWithComments[]) {
    const categoryCounts: Record<string, number> = {};
    const cityCounts: Record<string, number> = {};
    const locationIncidents = new Map<string, { 
      count: number; 
      categories: string[]; 
      reports: { id: number; category: string; date: Date; upvotes: number }[];
    }>();
    const cityCategories = new Map<string, Record<string, number>>();

    const reportDetails = reports.map((report) => {
      const isKonfident = Boolean(report.konfident);
      const category = String(isKonfident
        ? (report.konfidentCategory ?? 'UNKNOWN')
        : (report.nieKonfidentCategory ?? 'UNKNOWN'));
      
      const city = report.city ?? 'Unknown';
      const location = String(report.street ?? 'N/A');

      categoryCounts[category] = (categoryCounts[category] || 0) + 1;

      cityCounts[city] = (cityCounts[city] || 0) + 1;

      const locationKey = `${city} - ${location}`;
      const existing = locationIncidents.get(locationKey) ?? { count: 0, categories: [], reports: [] };
      existing.count++;
      if (!existing.categories.includes(category)) {
        existing.categories.push(category);
      }
      existing.reports.push({
        id: report.id,
        category,
        date: report.date,
        upvotes: report.upvotes,
      });
      locationIncidents.set(locationKey, existing);

      if (!cityCategories.has(city)) {
        cityCategories.set(city, {});
      }
      const cityCats = cityCategories.get(city)!;
      cityCats[category] = (cityCats[category] || 0) + 1;

      return {
        id: report.id,
        title: report.title || 'Untitled Report',
        category,
        date: report.date,
        city,
        location,
        fullLocation: locationKey,
        note: report.note,
        upvotes: report.upvotes,
        downvotes: report.downvotes,
        commentsCount: report.comments.length,
        konfident: isKonfident,
        comments: report.comments.map((c) => ({
          content: c.content,
          createdAt: c.createdAt,
        })),
      };
    });

    const dangerousLocations = Array.from(locationIncidents.entries())
      .filter(([_, data]) => data.count >= 2)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10)
      .map(([location, data]) => ({
        location,
        incidentCount: data.count,
        categories: data.categories,
        reports: data.reports,
      }));

    const dates = reports.map(r => r.createdAt.getTime());
    const timeRange = {
      oldest: new Date(Math.min(...dates)),
      newest: new Date(Math.max(...dates)),
    };

    return {
      totalReports: reports.length,
      categoryCounts,
      cityCounts,
      cityCategories: Object.fromEntries(cityCategories),
      dangerousLocations,
      reportDetails,
      timeRange,
    };
  }

  private buildAnalysisPrompt(analysisData: any, isSingleReport: boolean, isKonfidentAnalysis: boolean): string {
    const reportsText = analysisData.reportDetails
      .slice(0, 20)
      .map((report: any) => {
        const commentsText = report.comments
          .map((c: any) => `  - "${c.content}"`)
          .join('\n');

        return `Report #${report.id}: ${report.title}
Category: ${report.category} | City: ${report.city} | Location: ${report.location}
Date: ${report.date} | Engagement: ${report.upvotes}↑ ${report.downvotes}↓
${commentsText ? `Comments:\n${commentsText}` : 'No comments'}`;
      })
      .join('\n---\n');

    const dangerousAreasText = analysisData.dangerousLocations
      .map((loc: any) => `${loc.location}: ${loc.incidentCount} incidents (${loc.categories.join(', ')})`)
      .join('\n');

    const scope = isSingleReport ? 'this specific report' : 'all these reports';
    
    const reportTypeContext = isKonfidentAnalysis 
      ? `These are KONFIDENT reports - incidents and problems that citizens are reporting to authorities (crimes, violations, public safety issues, social problems).`
      : `These are NIEKONFIDENT reports - sightings and warnings about law enforcement presence (police patrols, speed cameras, roadblocks, parking enforcement).`;

    const analysisGoals = isKonfidentAnalysis
      ? `Focus on:
- Public safety threats and crime patterns
- Areas requiring urgent intervention
- Citizen safety recommendations
- Law enforcement action needed
- Future risk predictions based on patterns`
      : `Focus on:
- Law enforcement activity patterns
- Areas with heavy police presence
- Driver awareness and route planning
- Community awareness of enforcement zones
- Predicted enforcement activity zones`;

    const predictionGoals = isKonfidentAnalysis
      ? `PREDICTIONS (Based on current patterns, predict IN POLISH):
- Which areas might see increased incidents in next 7-14 days
- Which crime categories are likely to escalate
- Time patterns (peak danger hours/days)
- Preventive measures citizens should take`
      : `PREDICTIONS (Based on current patterns, predict IN POLISH):
- Where police activity is likely to increase in next 7-14 days
- Which routes may have increased enforcement
- Time patterns (peak enforcement hours/days)
- Areas where new speed cameras/roadblocks might appear`;

    return `You are an advanced risk analysis AI for a community safety platform in Poland. Analyze ${scope} and provide CONCISE, ACTIONABLE insights IN POLISH LANGUAGE.

${reportTypeContext}

CRITICAL INSTRUCTIONS:
- All responses MUST be in Polish language
- Be CONCISE and DIRECT - avoid filler phrases
- NO buzzwords or generic statements like "potrzebujemy więcej danych", "ważne jest monitorowanie", "nie należy lekceważyć"
- Focus on SPECIFIC, ACTIONABLE insights only
- Keep analysis to 1 sentence maximum
- Provide concrete facts and recommendations only

${analysisGoals}

DATA SUMMARY:
- Total Reports: ${analysisData.totalReports}
- Time Range: ${analysisData.timeRange.oldest.toLocaleDateString()} to ${analysisData.timeRange.newest.toLocaleDateString()}
- Category Breakdown: ${JSON.stringify(analysisData.categoryCounts)}
- City Distribution: ${JSON.stringify(analysisData.cityCounts)}
${dangerousAreasText ? `\nHIGH-INCIDENT LOCATIONS:\n${dangerousAreasText}` : ''}

RECENT REPORTS:
${reportsText}

REQUIRED ANALYSIS (CONCISE AND ACTIONABLE IN POLISH):

1. ANALYSIS: [1 sentence maximum. State facts: dominant categories, geographic patterns, specific concerns. NO filler phrases.]

2. DANGEROUS_AREAS: [For each high-incident location]:
   - Location: [address/area]
   - City: [city name]
   - Risk Score: [1-10]
   - Warning: [ONE specific, concrete warning IN POLISH]
   - Avoid: [ONE specific action to take IN POLISH]

3. CITY_RISKS: [For each city with reports]:
   - City: [name]
   - Risk: [LOW/MEDIUM/HIGH]
   - Critical Areas: [list specific dangerous areas]
   - Recommendations: [1 SPECIFIC, CONCRETE actions IN POLISH - no generic advice]

4. CATEGORY_INSIGHTS: [For each category]:
   - Category: [name]
   - Trend: [INCREASING/STABLE/DECREASING]
   - Top Locations: [cities with most incidents]
   - Urgency: [LOW/MEDIUM/HIGH]

5. TREND_ANALYSIS: [1 sentence. Specific patterns only. NO generic statements.]

6. ${predictionGoals}
   For each prediction provide IN POLISH:
   - Timeframe: [next 3 days / next week / next 2 weeks]
   - Category: [specific category]
   - Location: [specific city/area]
   - Likelihood: [LOW/MEDIUM/HIGH]
   - Reasoning: [WHY this prediction based on data patterns]
   - Preventive: [2-3 SPECIFIC actions to take]

AVOID THESE PHRASES:
- "Potrzebujemy więcej danych"
- "Ważne jest monitorowanie"
- "Nie należy lekceważyć"
- "To tylko początek"
- "Może to prowadzić do"
- Generic safety advice

INCLUDE:
- Concrete action items
- Factual observations
- Direct recommendations
- Data-driven predictions [MOST IMPORTANT!]

Format each section clearly with the section name followed by CONCISE content IN POLISH [BE SPECIFIC!].`;
  }

  private parseAiResponse(aiText: string, analysisData: any): Analysis {
    const riskMatch = /(?:OVERALL_RISK|RISK_LEVEL):\s*(LOW|MEDIUM|HIGH)/i.exec(aiText);
    const overallRisk = (riskMatch?.[1]?.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH') || 'MEDIUM';

    const analysisMatch = /ANALYSIS:\s*([\s\S]*?)(?=DANGEROUS_AREAS:|CITY_RISKS:|$)/i.exec(aiText);
    const analysis = analysisMatch?.[1]?.trim() || 'Analiza w trakcie na podstawie obecnych wzorców danych.';


    const dangerousAreas = this.extractDangerousAreas(aiText, analysisData);

    const locationRisks = this.extractLocationRisks(aiText, analysisData);

    const categoryInsights = this.extractCategoryInsights(aiText, analysisData);

    const safetyTipsMatch = /SAFETY_TIPS:\s*([\s\S]*?)(?=GENERAL_RECOMMENDATIONS:|TREND_ANALYSIS:|$)/i.exec(aiText);
    const safetyTips = this.extractBulletPoints(safetyTipsMatch?.[1] || '').slice(0, 5);
    if (safetyTips.length === 0) {
      const categories = Object.keys(analysisData.categoryCounts);
      if (categories.includes('ROBBERY') || categories.includes('AGRESSIVE_PERSON')) {
        safetyTips.push(
          'Unikaj odizolowanych miejsc po zmroku',
          'Schowaj wartościowe przedmioty',
          'W razie zagrożenia dzwoń 112'
        );
      } else if (categories.includes('PARKING_VIOLATION')) {
        safetyTips.push(
          'Parkuj tylko w wyznaczonych miejscach',
          'Sprawdź znaki przed opuszczeniem pojazdu'
        );
      } else {
        safetyTips.push(
          'Obserwuj otoczenie',
          'Zgłaszaj incydenty przez aplikację'
        );
      }
    }

    const recsMatch = /GENERAL_RECOMMENDATIONS:\s*([\s\S]*?)(?=TREND_ANALYSIS:|$)/i.exec(aiText);
    const generalRecommendations = this.extractBulletPoints(recsMatch?.[1] || '').slice(0, 4);
    if (generalRecommendations.length === 0) {
      const topCities = Object.entries(analysisData.cityCounts)
        .sort(([, a], [, b]) => (b as number) - (a as number))
        .slice(0, 2)
        .map(([city]) => city);
      
      if (topCities.length > 0) {
        generalRecommendations.push(
          `Zwiększyć patrole w: ${topCities.join(', ')}`,
          'Monitorować powtarzające się lokalizacje'
        );
      } else {
        generalRecommendations.push('Kontynuować monitorowanie');
      }
    }

    const trendMatch = /TREND_ANALYSIS:\s*([\s\S]*?)(?=PREDICTIONS:|$)/i.exec(aiText);
    const trendAnalysis = trendMatch?.[1]?.trim() || 'Analiza trendów wymaga więcej danych czasowych.';

    const predictions = this.extractPredictions(aiText, analysisData);

    const highPriorityCategories = new Set(['CRIME', 'EMERGENCY']);
    const highPriorityReports = analysisData.reportDetails.filter(
      (r: any) => highPriorityCategories.has(r.category)
    ).length;

    return {
      overallRisk,
      analysis,
      generalRecommendations,
      dangerousAreas,
      locationRisks,
      categoryInsights,
      safetyTips,
      trendAnalysis,
      predictions,
      reportSummary: {
        totalReports: analysisData.totalReports,
        categoryCounts: analysisData.categoryCounts,
        highPriorityReports,
        timeRange: analysisData.timeRange,
      },
      timestamp: new Date(),
    };
  }

  private extractDangerousAreas(aiText: string, analysisData: any): DangerousArea[] {
    const areas: DangerousArea[] = [];

    for (const loc of analysisData.dangerousLocations.slice(0, 5)) {
      const [city, ...addressParts] = loc.location.split(' - ');
      const address = addressParts.join(' - ');

      const hasCrime = loc.categories.includes('CRIME');
      const hasEmergency = loc.categories.includes('EMERGENCY');
      const baseScore = Math.min(10, 5 + loc.incidentCount);
      const riskScore = hasCrime || hasEmergency ? Math.min(10, baseScore + 2) : baseScore;

      areas.push({
        location: address || loc.location,
        city: city || 'Unknown',
        riskScore,
        incidentCount: loc.incidentCount,
        primaryCategories: loc.categories,
        warning: this.generateWarning(loc.categories, loc.incidentCount),
        avoidanceRecommendation: this.generateAvoidanceRec(loc.categories, address || loc.location),
      });
    }

    return areas;
  }

  private extractLocationRisks(aiText: string, analysisData: any): LocationRisk[] {
    const risks: LocationRisk[] = [];
    const cityData = analysisData.cityCategories;

    for (const [city, categories] of Object.entries(cityData) as [string, Record<string, number>][]) {
      const totalReports = Object.values(categories).reduce((sum, count) => sum + count, 0);
      const crimeCount = categories['CRIME'] || 0;
      const emergencyCount = categories['EMERGENCY'] || 0;
      const criticalCount = crimeCount + emergencyCount;

      let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
      if (criticalCount > 5 || totalReports > 20) riskLevel = 'HIGH';
      else if (criticalCount > 2 || totalReports > 10) riskLevel = 'MEDIUM';

      const criticalAreas = analysisData.dangerousLocations
        .filter((loc: any) => loc.location.startsWith(city))
        .slice(0, 3)
        .map((loc: any) => loc.location.split(' - ')[1] || loc.location);

      risks.push({
        city,
        riskLevel,
        reportCount: totalReports,
        criticalAreas,
        recommendations: this.generateCityRecommendations(city, categories, criticalCount),
      });
    }

    return risks.sort((a, b) => b.reportCount - a.reportCount);
  }

  private extractCategoryInsights(aiText: string, analysisData: any): CategoryInsight[] {
    const insights: CategoryInsight[] = [];
    const categories = analysisData.categoryCounts;

    for (const [category, count] of Object.entries(categories) as [string, number][]) {
      const topLocations = this.getTopLocationsForCategory(category, analysisData);
      
      let urgencyLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
      if (['CRIME', 'EMERGENCY'].includes(category)) urgencyLevel = 'HIGH';
      else if (category === 'TRAFFIC' && count > 10) urgencyLevel = 'MEDIUM';
      else if (count > 15) urgencyLevel = 'MEDIUM';

      insights.push({
        category,
        count,
        trend: this.determineTrend(category, analysisData),
        topLocations,
        urgencyLevel,
      });
    }

    return insights.sort((a, b) => b.count - a.count);
  }

  private extractBulletPoints(text: string): string[] {
    return text
      .split('\n')
      .filter((line) => line.trim().match(/^[-•*]\s+/))
      .map((line) => line.replace(/^[-•*]\s+/, '').trim())
      .filter((line) => line.length > 0);
  }

  private generateWarning(categories: string[], count: number): string {
    if (categories.includes('CRIME')) {
      return `HIGH CRIME AREA: ${count} incidents reported. Exercise extreme caution.`;
    }
    if (categories.includes('EMERGENCY')) {
      return `EMERGENCY HOTSPOT: ${count} emergencies reported. Immediate attention required.`;
    }
    if (categories.includes('TRAFFIC')) {
      return `TRAFFIC INCIDENT ZONE: ${count} incidents. Expect delays and hazards.`;
    }
    return `INCIDENT HOTSPOT: ${count} reports filed. Stay vigilant.`;
  }

  private generateAvoidanceRec(categories: string[], location: string): string {
    if (categories.includes('CRIME')) {
      return `Avoid ${location} especially after dark. Use alternative routes and stay in well-lit areas.`;
    }
    if (categories.includes('EMERGENCY')) {
      return `Area may have ongoing emergency situations. Follow official instructions and avoid unless necessary.`;
    }
    if (categories.includes('TRAFFIC')) {
      return `Plan alternative routes. Expect significant delays near ${location}.`;
    }
    return `Exercise increased caution when near ${location}. Monitor for updates.`;
  }

  private generateCityRecommendations(city: string, categories: Record<string, number>, criticalCount: number): string[] {
    const recs: string[] = [];
    
    if (criticalCount > 5) {
      recs.push(`${city}: Increase police presence in high-crime areas`);
      recs.push(`Implement community watch programs`);
    } else if (criticalCount > 2) {
      recs.push(`${city}: Enhanced monitoring recommended`);
    } else {
      recs.push(`${city}: Continue regular patrol schedules`);
    }

    if (categories['TRAFFIC'] > 5) {
      recs.push('Address traffic management and infrastructure issues');
    }

    if (recs.length === 1) {
      recs.push('Maintain community engagement and reporting');
    }

    return recs.slice(0, 3);
  }

  private getTopLocationsForCategory(category: string, analysisData: any): string[] {
    const cityCategories = analysisData.cityCategories;
    return Object.entries(cityCategories)
      .filter(([_, cats]: [string, any]) => cats[category] > 0)
      .sort(([_a, catsA]: [string, any], [_b, catsB]: [string, any]) => 
        (catsB[category] || 0) - (catsA[category] || 0)
      )
      .slice(0, 3)
      .map(([city]) => city);
  }

  private determineTrend(category: string, analysisData: any): 'INCREASING' | 'STABLE' | 'DECREASING' {
    const categoryReports = analysisData.reportDetails
      .filter((r: any) => r.category === category)
      .sort((a: any, b: any) => b.date.getTime() - a.date.getTime());

    if (categoryReports.length < 4) return 'STABLE';

    const recentHalf = categoryReports.slice(0, Math.floor(categoryReports.length / 2));
    const olderHalf = categoryReports.slice(Math.floor(categoryReports.length / 2));

    const recentCount = recentHalf.length;
    const olderCount = olderHalf.length;

    if (recentCount > olderCount * 1.2) return 'INCREASING';
    if (recentCount < olderCount * 0.8) return 'DECREASING';
    return 'STABLE';
  }

  private extractPredictions(aiText: string, analysisData: any): Prediction[] {
    const predictions: Prediction[] = [];

    const predictionsSection = /PREDICTIONS:\s*([\s\S]*?)(?=\n\n|$)/i.exec(aiText);
    
    if (predictionsSection) {
      const lines = predictionsSection[1].split('\n').filter(line => line.trim());
      
      let currentPrediction: Partial<Prediction> = {};
      
      for (const line of lines) {
        const trimmed = line.trim();
        
        if (trimmed.match(/^[-•*]\s*Timeframe:/i)) {
          if (currentPrediction.timeframe) {
            predictions.push(currentPrediction as Prediction);
            currentPrediction = {};
          }
          currentPrediction.timeframe = trimmed.replace(/^[-•*]\s*Timeframe:\s*/i, '').trim();
        } else if (trimmed.match(/^[-•*]\s*Category:/i)) {
          currentPrediction.category = trimmed.replace(/^[-•*]\s*Category:\s*/i, '').trim();
        } else if (trimmed.match(/^[-•*]\s*Location:/i)) {
          currentPrediction.location = trimmed.replace(/^[-•*]\s*Location:\s*/i, '').trim();
        } else if (trimmed.match(/^[-•*]\s*Likelihood:/i)) {
          const likelihood = trimmed.replace(/^[-•*]\s*Likelihood:\s*/i, '').trim().toUpperCase();
          if (likelihood === 'LOW' || likelihood === 'MEDIUM' || likelihood === 'HIGH') {
            currentPrediction.likelihood = likelihood as 'LOW' | 'MEDIUM' | 'HIGH';
          }
        } else if (trimmed.match(/^[-•*]\s*Reasoning:/i)) {
          currentPrediction.reasoning = trimmed.replace(/^[-•*]\s*Reasoning:\s*/i, '').trim();
        } else if (trimmed.match(/^[-•*]\s*Preventive:/i)) {
          const measures = trimmed.replace(/^[-•*]\s*Preventive:\s*/i, '').trim();
          currentPrediction.preventiveMeasures = measures.split(/[,;]/).map(m => m.trim()).filter(m => m);
        }
      }
      
      if (currentPrediction.timeframe) {
        predictions.push(currentPrediction as Prediction);
      }
    }

    if (predictions.length < 2) {
      predictions.push(...this.generateFallbackPredictions(analysisData));
    }
    
    return predictions.slice(0, 5);
  }

  private generateFallbackPredictions(analysisData: any): Prediction[] {
    const predictions: Prediction[] = [];

    const categories = Object.keys(analysisData.categoryCounts);
    for (const category of categories) {
      const trend = this.determineTrend(category, analysisData);
      if (trend === 'INCREASING') {
        const topLocations = this.getTopLocationsForCategory(category, analysisData);
        if (topLocations.length > 0) {
          const categoryReports = analysisData.reportDetails.filter((r: any) => r.category === category);
          const recentReports = categoryReports.slice(0, Math.ceil(categoryReports.length / 2));
          const avgUpvotes = recentReports.reduce((sum: number, r: any) => sum + r.upvotes, 0) / recentReports.length;
          
          predictions.push({
            timeframe: 'następne 7 dni',
            category,
            location: topLocations[0],
            likelihood: avgUpvotes > 5 ? 'HIGH' : 'MEDIUM',
            reasoning: `${category} wzrosło o ${Math.round((recentReports.length / categoryReports.length) * 100)}% w ostatnim okresie w ${topLocations[0]}`,
            preventiveMeasures: this.generateCategorySpecificMeasures(category, topLocations[0], analysisData),
          });
        }
      }
    }

    if (analysisData.dangerousLocations && analysisData.dangerousLocations.length > 0) {
      const topLocation = analysisData.dangerousLocations[0];
      const [city, ...addressParts] = topLocation.location.split(' - ');
      const address = addressParts.join(' - ');

      const locationReports = topLocation.reports;
      const recentDays = locationReports.filter((r: any) => {
        const daysDiff = (new Date().getTime() - new Date(r.date).getTime()) / (1000 * 60 * 60 * 24);
        return daysDiff <= 7;
      }).length;
      
      predictions.push({
        timeframe: 'następne 14 dni',
        category: topLocation.categories[0] || 'UNKNOWN',
        location: address || city || topLocation.location,
        likelihood: recentDays >= 3 ? 'HIGH' : 'MEDIUM',
        reasoning: `${topLocation.incidentCount} zgłoszeń (${recentDays} w ostatnim tygodniu) - wzrost aktywności ${topLocation.categories.join(', ')}`,
        preventiveMeasures: this.generateLocationSpecificMeasures(topLocation, city, analysisData),
      });
    }

    const cityGrowth = this.analyzeCityGrowth(analysisData);
    if (cityGrowth !== null) {
      predictions.push({
        timeframe: 'następne 10 dni',
        category: cityGrowth.topCategory,
        location: cityGrowth.city,
        likelihood: cityGrowth.growthRate > 50 ? 'HIGH' : 'MEDIUM',
        reasoning: `${cityGrowth.city}: ${cityGrowth.topCategory} wzrósł o ${String(cityGrowth.growthRate)}% - identyfikowany wzorzec eskalacji`,
        preventiveMeasures: this.generateCitySpecificMeasures(cityGrowth, analysisData),
      });
    }
    
    return predictions;
  }

  private generateCategorySpecificMeasures(category: string, location: string, analysisData: any): string[] {
    const measures: string[] = [];
    const categoryReports = analysisData.reportDetails.filter((r: any) => r.category === category && r.city === location);

    const dates = categoryReports.map((r: any) => new Date(r.date));
    const hours = dates.map(d => d.getHours());
    const avgHour = hours.reduce((sum, h) => sum + h, 0) / hours.length;
    
    if (avgHour >= 18 || avgHour <= 6) {
      measures.push(`Zwiększona aktywność ${category} wieczorem/nocą w ${location} - unikaj godzin ${Math.floor(avgHour)}-${Math.ceil(avgHour) + 2}`);
    } else {
      measures.push(`Szczyt zgłoszeń ${category} około godz. ${Math.floor(avgHour)}:00 w ${location}`);
    }

    const upvotedReports = categoryReports.filter((r: any) => r.upvotes > 3);
    if (upvotedReports.length > 0) {
      const commonLocations = [...new Set(upvotedReports.map((r: any) => r.location))].slice(0, 2);
      measures.push(`Najczęściej zgłaszane miejsca: ${commonLocations.join(', ')}`);
    }

    if (category.includes('PATROL') || category.includes('COPS')) {
      measures.push(`Spodziewaj się wzmożonych kontroli w rejonie ${location} - planuj dodatkowy czas na przejazd`);
    } else if (category.includes('PARKING')) {
      measures.push(`Kontrole parkowania nasilają się w ${location} - parkuj tylko w oznaczonych miejscach`);
    } else if (category.includes('SPEED') || category.includes('CAMERA')) {
      measures.push(`Przewidywane dodatkowe fotoradary w ${location} - przestrzegaj ograniczeń prędkości`);
    } else if (category.includes('ROBBERY') || category.includes('CRIME')) {
      measures.push(`${categoryReports.length} przypadków w ostatnim okresie - nie chodź sam po ${location} po zmroku`);
    } else if (category.includes('VANDALISM')) {
      measures.push(`Wzrost dewastacji w ${location} - zabezpiecz mienie, parkuj w oświetlonych miejscach`);
    }
    
    return measures.slice(0, 3);
  }

  private generateLocationSpecificMeasures(location: any, city: string, analysisData: any): string[] {
    const measures: string[] = [];
    const reports = location.reports;

    const daysActive = [...new Set(reports.map((r: any) => new Date(r.date).toDateString()))].length;
    if (daysActive >= 5) {
      measures.push(`Codzienne zgłoszenia w ostatnim tygodniu - obszar wysokiego ryzyka wymaga unikania`);
    }

    const avgUpvotes = reports.reduce((sum: number, r: any) => sum + r.upvotes, 0) / reports.length;
    if (avgUpvotes > 5) {
      measures.push(`Wysoka wiarygodność zgłoszeń (średnio ${Math.round(avgUpvotes)} potwierdzeń) - zagrożenie zweryfikowane przez społeczność`);
    }

    const categories = location.categories;
    if (categories.some((c: string) => c.includes('POLICE') || c.includes('PATROL'))) {
      measures.push(`Stała obecność policji - ${city} wzmacnia patrole, spodziewaj się kontroli drogowych`);
    } else if (categories.some((c: string) => c.includes('CRIME') || c.includes('ROBBERY') || c.includes('AGGRESSIVE'))) {
      const address = location.location.split(' - ')[1] || location.location;
      measures.push(`Unikaj ${address} szczególnie po zmroku - ${location.incidentCount} incydentów bezpieczeństwa`);
    } else if (categories.some((c: string) => c.includes('SPEED') || c.includes('CAMERA'))) {
      measures.push(`Prognozowane nowe punkty pomiaru prędkości - dozwolona prędkość będzie ściśle egzekwowana`);
    }
    
    return measures.slice(0, 3);
  }

  private generateCitySpecificMeasures(cityGrowth: any, analysisData: any): string[] {
    const measures: string[] = [];
    const cityReports = analysisData.reportDetails.filter((r: any) => r.city === cityGrowth.city);

    const streetCounts = cityReports.reduce((acc: any, r: any) => {
      acc[r.location] = (acc[r.location] || 0) + 1;
      return acc;
    }, {});
    const topStreets = Object.entries(streetCounts)
      .sort((a: any, b: any) => b[1] - a[1])
      .slice(0, 2)
      .map((entry: any) => entry[0]);
    
    if (topStreets.length > 0) {
      measures.push(`Koncentracja zdarzeń: ${topStreets.join(' i ')} - priorytetowe obszary do omijania`);
    }

    const recentWeek = cityReports.filter((r: any) => {
      const daysDiff = (new Date().getTime() - new Date(r.date).getTime()) / (1000 * 60 * 60 * 24);
      return daysDiff <= 7;
    });
    
    if (recentWeek.length > cityReports.length * 0.4) {
      measures.push(`${recentWeek.length} zgłoszeń w ostatnim tygodniu w ${cityGrowth.city} - sytuacja eskaluje szybko`);
    }

    if (cityGrowth.topCategory.includes('PARKING')) {
      measures.push(`Kampania kontroli parkowania w ${cityGrowth.city} - używaj parkingów strzeżonych lub komunikacji miejskiej`);
    } else if (cityGrowth.topCategory.includes('PATROL') || cityGrowth.topCategory.includes('ROADBLOCK')) {
      measures.push(`Wzmożone działania policji w ${cityGrowth.city} - planuj więcej czasu na przejazdy przez miasto`);
    }
    
    return measures.slice(0, 3);
  }

  private analyzeCityGrowth(analysisData: any): { city: string; growthRate: number; topCategory: string; recentCount: number } | null {
    const cities = Object.keys(analysisData.cityCounts);
    let maxGrowth = 0;
    let growthCity: { city: string; growthRate: number; topCategory: string; recentCount: number } | null = null;
    
    for (const city of cities) {
      const cityReports = analysisData.reportDetails.filter((r: any) => r.city === city);
      if (cityReports.length < 4) continue;
      
      const sorted = cityReports.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const recentHalf = sorted.slice(0, Math.floor(sorted.length / 2));
      const olderHalf = sorted.slice(Math.floor(sorted.length / 2));
      
      const growthRate = ((recentHalf.length - olderHalf.length) / olderHalf.length) * 100;
      
      if (growthRate > maxGrowth) {
        maxGrowth = growthRate;

        const categoryCounts: Record<string, number> = {};
        recentHalf.forEach((r: any) => {
          categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
        });
        const topCategory = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
        
        growthCity = {
          city,
          growthRate: Math.round(growthRate),
          topCategory: topCategory || 'UNKNOWN',
          recentCount: recentHalf.length,
        };
      }
    }
    
    return maxGrowth > 20 ? growthCity : null;
  }

  private generateCountryWideRecommendations(analysisData: ReturnType<typeof this.prepareAnalysisData>, isKonfidentAnalysis: boolean): string[] {
    const recommendations: string[] = [];

    const topCategories = Object.entries(analysisData.categoryCounts)
      .toSorted(([, a], [, b]) => b - a)
      .slice(0, 3);
    
    if (topCategories.length > 0) {
      const [topCategory, count] = topCategories[0];
      const percentage = Math.round((count / analysisData.totalReports) * 100);
      
      if (isKonfidentAnalysis) {
        if (topCategory.includes('PARKING')) {
          recommendations.push(`${String(percentage)}% zgłoszeń to nieprawidłowe parkowanie - rozważ kampanię edukacyjną i zwiększenie kontroli w całym kraju`);
        } else if (topCategory.includes('ROBBERY') || topCategory.includes('CRIME')) {
          recommendations.push(`${String(count)} przypadków ${topCategory} - priorytet dla patroli w godzinach wieczornych we wszystkich miastach`);
        } else if (topCategory.includes('VANDALISM')) {
          recommendations.push(`Seria dewastacji w całym kraju (${String(count)}) - wzmocnić oświetlenie publiczne i monitoring wizyjny`);
        } else if (topCategory.includes('HOMELESS')) {
          recommendations.push(`${String(count)} zgłoszeń bezdomności - uruchomić ogólnopolskie programy wsparcia i schroniska`);
        } else if (topCategory.includes('AGGRESSIVE')) {
          recommendations.push(`${String(count)} incydentów agresji - szkolenia służb i kampania społeczna przeciwko agresji`);
        }
      } else {
        if (topCategory.includes('SPEED') || topCategory.includes('CAMERA')) {
          recommendations.push(`${String(count)} fotoradarów aktywnych - krajowa kampania kontroli prędkości, przestrzegaj limitów`);
        } else if (topCategory.includes('PATROL') || topCategory.includes('COPS')) {
          recommendations.push(`${String(count)} patroli w terenie - wzmożona obecność policji, planuj dłuższy czas przejazdu`);
        } else if (topCategory.includes('ROADBLOCK')) {
          recommendations.push(`${String(count)} blokad drogowych - kontrole dokumentów i trzeźwości w całym kraju`);
        } else if (topCategory.includes('PARKING_ENFORCEMENT')) {
          recommendations.push(`${String(count)} kontroli parkowania - strefowanie i egzekwowanie opłat parkingowych w miastach`);
        }
      }
    }

    const topCities = Object.entries(analysisData.cityCounts)
      .toSorted(([, a], [, b]) => b - a)
      .slice(0, 3);
    
    if (topCities.length >= 2) {
      const cityList = topCities.map(([city, count]) => `${city} (${String(count)})`).join(', ');
      recommendations.push(`Największa aktywność: ${cityList} - skoncentruj zasoby w tych lokalizacjach`);
    }

    if (analysisData.dangerousLocations && analysisData.dangerousLocations.length > 0) {
      const totalDangerousIncidents = analysisData.dangerousLocations.reduce((sum, loc) => sum + loc.incidentCount, 0);
      recommendations.push(`${String(analysisData.dangerousLocations.length)} miejsc wysokiego ryzyka z ${String(totalDangerousIncidents)} zdarzeniami - mapuj i monitoruj obszary krytyczne`);
    }

    const cityGrowth = this.analyzeCityGrowth(analysisData);
    if (cityGrowth) {
      recommendations.push(`${cityGrowth.city}: wzrost ${cityGrowth.topCategory} o ${String(cityGrowth.growthRate)}% - natychmiastowa reakcja i analiza przyczyn eskalacji`);
    }

    const avgReportsPerCity = analysisData.totalReports / Object.keys(analysisData.cityCounts).length;
    if (avgReportsPerCity > 40) {
      recommendations.push(`Wysoka średnia zgłoszeń na miasto (${String(Math.round(avgReportsPerCity))}) - sytuacja wymaga koordynacji ogólnopolskiej`);
    } else if (avgReportsPerCity < 10) {
      recommendations.push(`Niska aktywność użytkowników (śr. ${String(Math.round(avgReportsPerCity))} zgłoszeń/miasto) - promuj aplikację wśród społeczności`);
    }
    
    return recommendations.slice(0, 6);
  }

  async analyzeAllCities(konfident?: boolean): Promise<Record<string, Analysis>> {
    const whereClause: any = {};
    if (konfident !== undefined) {
      whereClause.konfident = konfident;
    }

    const allReports = await this.database.report.findMany({
      where: whereClause,
      select: { city: true },
      distinct: ['city'],
    });

    const cities = allReports
      .map(r => r.city)
      .filter((city): city is string => city !== null && city !== undefined);

    const analyses: Record<string, Analysis> = {};

    for (const city of cities) {
      try {
        analyses[city] = await this.analyze(konfident, city);
      } catch (error) {
        console.error(`Failed to analyze city ${city}:`, error);
        analyses[city] = this.getEmptyAnalysis(city);
      }
    }

    return analyses;
  }

  private getEmptyAnalysis(city: string): Analysis {
    return {
      overallRisk: 'LOW',
      analysis: `Brak dostępnych zgłoszeń dla miasta ${city}.`,
      generalRecommendations: ['Kontynuuj monitorowanie nowych zgłoszeń.'],
      dangerousAreas: [],
      locationRisks: [],
      categoryInsights: [],
      safetyTips: ['Bądź czujny w nieznanych okolicach', 'Zgłaszaj podejrzane działania'],
      trendAnalysis: 'Niewystarczające dane do analizy trendów.',
      predictions: [],
      reportSummary: {
        totalReports: 0,
        categoryCounts: {},
        highPriorityReports: 0,
        timeRange: {
          oldest: new Date(),
          newest: new Date(),
        },
      },
      timestamp: new Date(),
    };
  }

  async generateSummary(konfident?: boolean): Promise<{ 
    summary: string; 
    totalReports: number; 
    reportsByCity: Record<string, number>; 
    topCategories: Record<string, number>; 
    timeRange: { oldest: Date; newest: Date }; 
    predictions: Prediction[];
    recommendations: string[];
    timestamp: Date 
  }> {
    try {
      const whereClause: { konfident?: boolean } = {};
      if (konfident !== undefined) {
        whereClause.konfident = konfident;
      }

      const reports = await this.database.report.findMany({
        where: whereClause,
        include: {
          comments: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (reports.length === 0) {
        return {
          summary: 'Brak zgłoszeń do podsumowania.',
          totalReports: 0,
          reportsByCity: {},
          topCategories: {},
          timeRange: { oldest: new Date(), newest: new Date() },
          predictions: [],
          recommendations: [],
          timestamp: new Date(),
        };
      }

      const analysisData = this.prepareAnalysisData(reports);
      const isKonfidentAnalysis = konfident ?? false;

      const predictions = this.generateFallbackPredictions(analysisData);

      const recommendations = this.generateCountryWideRecommendations(analysisData, isKonfidentAnalysis);

      const model = this.genAI.getGenerativeModel({ model: 'models/gemini-2.0-flash' });

      const prompt = this.buildSummaryPrompt(analysisData, isKonfidentAnalysis, predictions);

      const result = await model.generateContent(prompt);
      const response = result.response;
      const summaryText = response.text().trim();

      return {
        summary: summaryText,
        totalReports: reports.length,
        reportsByCity: analysisData.cityCounts,
        topCategories: Object.fromEntries(
          Object.entries(analysisData.categoryCounts)
            .toSorted(([, a], [, b]) => b - a)
            .slice(0, 5)
        ),
        timeRange: analysisData.timeRange,
        predictions: predictions.slice(0, 5),
        recommendations: recommendations,
        timestamp: new Date(),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new HttpException(
        `Failed to generate summary: ${errorMessage}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  private buildSummaryPrompt(analysisData: ReturnType<typeof this.prepareAnalysisData>, isKonfidentAnalysis: boolean, predictions: Prediction[]): string {
    const reportTypeContext = isKonfidentAnalysis 
      ? `These are KONFIDENT reports - incidents and problems that citizens are reporting to authorities (crimes, violations, public safety issues, social problems).`
      : `These are NIEKONFIDENT reports - sightings and warnings about law enforcement presence (police patrols, speed cameras, roadblocks, parking enforcement).`;

    const topCategories = Object.entries(analysisData.categoryCounts)
      .toSorted(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([category, count]) => `${category}: ${String(count)}`)
      .join(', ');

    const cityBreakdown = Object.entries(analysisData.cityCounts)
      .toSorted(([, a], [, b]) => b - a)
      .map(([city, count]) => `${city}: ${String(count)} zgłoszeń`)
      .join('\n');

    const totalReports = String(analysisData.totalReports);
    const oldestDate = analysisData.timeRange.oldest.toLocaleDateString();
    const newestDate = analysisData.timeRange.newest.toLocaleDateString();
    const dangerousCount = String(analysisData.dangerousLocations.length);

    const predictionsText = predictions.slice(0, 3).map((p, idx) => 
      `${idx + 1}. ${p.category} w ${p.location} - ${p.reasoning} (${p.likelihood})`
    ).join('\n');

    return `You are an expert AI analyst for a community safety platform in Poland.

${reportTypeContext}

DATA SUMMARY:
- Top Categories: ${topCategories}
- Dangerous Locations: ${dangerousCount}

CITY BREAKDOWN:
${cityBreakdown}

TOP DATA-DRIVEN PREDICTIONS:
${predictionsText || 'No significant trends detected'}

TASK: Generate a COUNTRY-WIDE situation overview IN POLISH with EXACTLY 4 sentences about the current situation in Poland.

CRITICAL REQUIREMENTS:
- Sentence 1: Current state - Overall statistics with top categories and cities (use personal, engaging language)
- Sentence 2: PREDICTION-FOCUSED - Reference specific predictions (locations, categories, likelihood, timeframes) - address reader directly
- Sentence 3: PREDICTION-FOCUSED - Discuss trends and expected developments based on prediction data - use "you" language
- Sentence 4: City comparison or country-wide pattern summary with personal tone

Each sentence should:
- Be a complete sentence (not a bullet point)
- Use PERSONAL, ENGAGING language (e.g., "możesz spodziewać się", "warto unikać", "zwróć uwagę")
- Include SPECIFIC numbers and locations
- Provide concrete, actionable insights
- AT LEAST 2 sentences MUST directly reference the predictions above
- Address the reader directly when giving advice

Format your response as a paragraph with EXACTLY 4 sentences.

CRITICAL INSTRUCTIONS:
- Write EXACTLY 4 sentences, NO MORE, NO LESS
- Use PERSONAL, CONVERSATIONAL TONE - speak directly to the reader
- FOCUS HEAVILY on the predictions data provided above
- Mention specific prediction locations, categories, and likelihood levels
- Use Polish language exclusively with personal pronouns (ty, twój, możesz, powinieneś)
- Each sentence should provide unique insight (don't repeat information)
- NO generic phrases like "należy monitorować", "to wymaga uwagi"
- Use phrases like: "możesz spodziewać się", "uważaj na", "planuj ostrożnie", "zwróć uwagę"
- Start directly with concrete observations
- Make predictions the CENTER of your analysis

Example of good PERSONAL prediction-focused overview:
"W całej Polsce odnotowaliśmy 78 zgłoszeń, z dominacją fotoradarów i patroli policyjnych. W ciągu najbliższych 7 dni możesz spodziewać się wzmożonej aktywności patroli na ul. Piotrkowskiej w Łodzi (prawdopodobieństwo WYSOKIE), więc planuj tam przejazd z dodatkowym zapasem czasu. Jeśli mieszkasz w Krakowie, przygotuj się na eskalację kontroli parkowania o 28% - najlepiej korzystaj z parkingów strzeżonych lub komunikacji miejskiej. Warszawa pozostaje stosunkowo spokojna z 12 zgłoszeniami, natomiast w Poznaniu koncentruje się aż 45% wszystkich raportów krajowych, więc tam bądź szczególnie czujny."

Generate the country overview now [BE SPECIFIC, PERSONAL AND PREDICTION-FOCUSED!]:`;
  }

}
