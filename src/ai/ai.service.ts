import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { DatabaseService } from '../database/database.service';
import type { Report, Comment } from '../../generated/prisma';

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

interface Analysis {
  overallRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  analysis: string;
  generalRecommendations: string[];
  dangerousAreas: DangerousArea[];
  locationRisks: LocationRisk[];
  categoryInsights: CategoryInsight[];
  safetyTips: string[];
  trendAnalysis: string;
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

  async analyze(reportId?: number, konfident?: boolean): Promise<Analysis> {
    try {
      let reports: ReportWithComments[];

      if (reportId) {
        const report = await this.database.report.findUnique({
          where: { id: reportId },
          include: {
            comments: true,
          },
        });

        if (!report) {
          throw new HttpException('Report not found', HttpStatus.NOT_FOUND);
        }

        reports = [report];
      } else {
        const whereClause = konfident !== undefined ? { konfident } : {};
        
        reports = await this.database.report.findMany({
          where: whereClause,
          include: {
            comments: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 50,
        });
      }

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

      const prompt = this.buildAnalysisPrompt(analysisData, reportId !== undefined, isKonfidentAnalysis);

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
- Law enforcement action needed`
      : `Focus on:
- Law enforcement activity patterns
- Areas with heavy police presence
- Driver awareness and route planning
- Community awareness of enforcement zones`;

    return `You are an advanced risk analysis AI for a community safety platform in Poland. Analyze ${scope} and provide CONCISE, ACTIONABLE insights IN POLISH LANGUAGE.

${reportTypeContext}

CRITICAL INSTRUCTIONS:
- All responses MUST be in Polish language
- Be CONCISE and DIRECT - avoid filler phrases
- NO buzzwords or generic statements like "potrzebujemy więcej danych", "ważne jest monitorowanie", "nie należy lekceważyć"
- Focus on SPECIFIC, ACTIONABLE insights only
- Keep analysis to 5-6 sentences maximum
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

1. ANALYSIS: [3-4 sentences maximum. State facts: dominant categories, geographic patterns, specific concerns. NO filler phrases.]

2. DANGEROUS_AREAS: [For each high-incident location]:
   - Location: [specific address/area]
   - City: [city name]
   - Risk Score: [1-10]
   - Warning: [ONE specific, concrete warning IN POLISH]
   - Avoid: [ONE specific action to take IN POLISH]

3. CITY_RISKS: [For each city with reports]:
   - City: [name]
   - Risk: [LOW/MEDIUM/HIGH]
   - Critical Areas: [list specific dangerous areas]
   - Recommendations: [2-3 SPECIFIC, CONCRETE actions IN POLISH - no generic advice]

4. CATEGORY_INSIGHTS: [For each category]:
   - Category: [name]
   - Trend: [INCREASING/STABLE/DECREASING]
   - Top Locations: [cities with most incidents]
   - Urgency: [LOW/MEDIUM/HIGH]

5. TREND_ANALYSIS: [2-3 sentences. Specific patterns only. NO generic statements.]

AVOID THESE PHRASES:
- "Potrzebujemy więcej danych"
- "Ważne jest monitorowanie"
- "Nie należy lekceważyć"
- "To tylko początek"
- "Może to prowadzić do"
- Generic safety advice

INCLUDE:
- Specific numbers and locations
- Concrete action items
- Factual observations
- Direct recommendations

Format each section clearly with the section name followed by CONCISE content IN POLISH.`;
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

    const trendMatch = /TREND_ANALYSIS:\s*([\s\S]*?)(?=\n\n|$)/i.exec(aiText);
    const trendAnalysis = trendMatch?.[1]?.trim() || 'Analiza trendów wymaga więcej danych czasowych.';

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

}
