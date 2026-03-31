/**
 * 住院挂床检测器 - TypeScript 类型定义
 */

// 数据来源枚举
export enum PatientSource {
  NURSING = '护理',
  IV = '输液',
  MEAL = '膳食',
  DOOR = '门禁'
}

// 患者在院/离院证据点
export interface PresenceEvidence {
  source: PatientSource;
  timestamp: Date;
  inHospital: boolean;  // true = 在院，false = 离院
}

// 护理记录
export interface NursingRecord {
  patientId: string;
  recordTime: Date;
  recordType?: string;  // 体温单、巡视记录等
}

// 输液记录
export interface IVRecord {
  patientId: string;
  executionTime: Date;
  medication?: string;
}

// 膳食记录
export interface MealRecord {
  patientId: string;
  mealTime: Date;
  mealType?: string;  // 早餐、午餐、晚餐
}

// 门禁刷卡记录
export interface DoorAccessRecord {
  patientId: string;
  accessTime: Date;
  doorId?: string;  // 门禁点/区域
}

// 住院记录
export interface HospitalizationStay {
  patientId: string;
  admissionDate: Date;
  dischargeDate: Date;
  department?: string;  // 科室
  avgDailyCost?: number;  // 日均费用（用于估算财务影响）
}

// 缺席时段
export interface SuspicionPeriod {
  start: Date;
  end: Date;
  hours: number;
  reason?: string;  // 分析缺席可能原因
}

// 挂床嫌疑个案
export interface SuspicionCase {
  patientId: string;
  admissionDate: Date;
  dischargeDate: Date;
  suspicionPeriods: SuspicionPeriod[];
  confidenceScore: number;  // 0-1，置信度评分
  evidenceSummary: string;  // 证据摘要
  riskLevel: 'high' | 'medium' | 'low';  // 风险等级
  department?: string;
}

// 验证结果
export interface ValidationResult {
  patientId: string;
  totalEvidencePoints: number;  // 总证据点数
  presentPoints: number;  // 在院证据点数
  absentPoints: number;  // 离院证据点数
  score: number;  // 在院率
}

// 科室统计
export interface DepartmentStats {
  department: string;
  totalPatients: number;
  suspicionCases: number;
  percentage: number;
}

// 风险等级分布
export interface RiskDistribution {
  high: number;
  medium: number;
  low: number;
}

// 财务影响估算
export interface FinancialImpact {
  estimatedDays: number;  // 估算虚报天数
  estimatedCost: number;  // 估算虚报费用
  avgDailyCost: number;  // 日均费用
}

// 报告摘要
export interface ReportSummary {
  totalPatients: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  departmentDistribution: DepartmentStats[];
  riskDistribution: RiskDistribution;
  financialImpact?: FinancialImpact;
}

// 数据包（加载后的所有数据）
export interface DataBundle {
  hospitalization: HospitalizationStay[];
  nursing: NursingRecord[];
  iv: IVRecord[];
  meal: MealRecord[];
  door: DoorAccessRecord[];
}

// 文件映射
export interface FileMapping {
  hospitalization?: string;
  nursing?: string;
  iv?: string;
  meal?: string;
  door?: string;
}

// 检测配置
export interface DetectorConfig {
  confidenceThresholdHigh: number;  // 高风险阈值
  confidenceThresholdMedium: number;  // 中风险阈值
  consecutiveHoursAbsent: number;  // 判定挂床的连续缺席小时数
  minEvidencePoints: number;  // 最少证据点数（跨几个数据源）
}

// CLI 配置
export interface CLIConfig {
  dataDir: string;
  outputDir: string;
  threshold: number;
  format: 'html' | 'json';
}
