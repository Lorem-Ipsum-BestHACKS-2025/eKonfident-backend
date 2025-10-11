export class DangerousAreaDto {
  location: string;
  city: string;
  riskScore: number;
  incidentCount: number;
  primaryCategories: string[];
  warning: string;
  avoidanceRecommendation: string;
}

export class LocationRiskDto {
  city: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  reportCount: number;
  criticalAreas: string[];
  recommendations: string[];
}

export class CategoryInsightDto {
  category: string;
  count: number;
  trend: 'INCREASING' | 'STABLE' | 'DECREASING';
  topLocations: string[];
  urgencyLevel: 'LOW' | 'MEDIUM' | 'HIGH';
}

export class TimeRangeDto {
  oldest: Date;
  newest: Date;
}

export class ReportSummaryDto {
  totalReports: number;
  categoryCounts: Record<string, number>;
  highPriorityReports: number;
  timeRange: TimeRangeDto;
}

export class AnalysisDto {
  overallRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  analysis: string;
  generalRecommendations: string[];
  dangerousAreas: DangerousAreaDto[];
  locationRisks: LocationRiskDto[];
  categoryInsights: CategoryInsightDto[];
  safetyTips: string[];
  trendAnalysis: string;
  reportSummary: ReportSummaryDto;
  timestamp: Date;
}
