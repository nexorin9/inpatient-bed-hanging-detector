/**
 * 住院挂床检测器 - 统计分析模块
 */

import {
  SuspicionCase,
  DepartmentStats,
  RiskDistribution,
  FinancialImpact,
  ReportSummary
} from '../types.js';

/**
 * 计算科室分布统计
 * @param cases 挂床嫌疑个案列表
 * @returns 科室统计数据列表
 */
export function calculateDepartmentDistribution(cases: SuspicionCase[]): DepartmentStats[] {
  const departmentMap = new Map<string, { total: number; suspicion: number }>();

  // 统计每个科室的患者数和嫌疑病例数
  for (const c of cases) {
    const dept = c.department || '未知科室';
    if (!departmentMap.has(dept)) {
      departmentMap.set(dept, { total: 0, suspicion: 0 });
    }
    const stats = departmentMap.get(dept)!;
    stats.total++;
    if (c.riskLevel === 'high' || c.riskLevel === 'medium') {
      stats.suspicion++;
    }
  }

  // 转换为数组并计算百分比
  const result: DepartmentStats[] = [];
  for (const [department, stats] of departmentMap) {
    result.push({
      department,
      totalPatients: stats.total,
      suspicionCases: stats.suspicion,
      percentage: stats.total > 0 ? Math.round((stats.suspicion / stats.total) * 1000) / 10 : 0
    });
  }

  // 按嫌疑比例降序排列
  result.sort((a, b) => b.percentage - a.percentage);
  return result;
}

/**
 * 分类统计风险等级分布
 * @param cases 挂床嫌疑个案列表
 * @returns 风险等级分布
 */
export function classifyRiskLevels(cases: SuspicionCase[]): RiskDistribution {
  const distribution: RiskDistribution = {
    high: 0,
    medium: 0,
    low: 0
  };

  for (const c of cases) {
    switch (c.riskLevel) {
      case 'high':
        distribution.high++;
        break;
      case 'medium':
        distribution.medium++;
        break;
      case 'low':
        distribution.low++;
        break;
    }
  }

  return distribution;
}

/**
 * 估算财务影响
 * @param cases 挂床嫌疑个案列表
 * @param avgDailyCost 默认日均费用（当个案无此数据时使用）
 * @returns 财务影响估算
 */
export function estimateFinancialImpact(cases: SuspicionCase[], avgDailyCost: number = 500): FinancialImpact {
  let totalEstimatedDays = 0;
  let totalCost = 0;
  let dailyCostSum = 0;
  let costCount = 0;

  for (const c of cases) {
    // 计算每个嫌疑个案的虚报天数
    for (const period of c.suspicionPeriods) {
      totalEstimatedDays += period.hours / 24;
    }

    // 使用个案的日均费用（如果提供），否则使用默认值
    const dailyCost = avgDailyCost;
    dailyCostSum += dailyCost;
    costCount++;
  }

  const avgCost = costCount > 0 ? dailyCostSum / costCount : avgDailyCost;
  totalCost = Math.round(totalEstimatedDays * avgCost);

  return {
    estimatedDays: Math.round(totalEstimatedDays * 10) / 10,
    estimatedCost: totalCost,
    avgDailyCost: Math.round(avgCost * 100) / 100
  };
}

/**
 * 生成报告摘要
 * @param cases 挂床嫌疑个案列表
 * @param avgDailyCost 默认日均费用
 * @returns 报告摘要
 */
export function generateSummary(cases: SuspicionCase[], avgDailyCost: number = 500): ReportSummary {
  const riskDistribution = classifyRiskLevels(cases);
  const departmentDistribution = calculateDepartmentDistribution(cases);
  const financialImpact = estimateFinancialImpact(cases, avgDailyCost);

  // 计算总患者数（基于唯一患者ID）
  const uniquePatients = new Set(cases.map(c => c.patientId));

  return {
    totalPatients: uniquePatients.size,
    highRisk: riskDistribution.high,
    mediumRisk: riskDistribution.medium,
    lowRisk: riskDistribution.low,
    departmentDistribution,
    riskDistribution,
    financialImpact
  };
}

/**
 * 获取高风险患者列表
 * @param cases 挂床嫌疑个案列表
 * @returns 高风险个案列表
 */
export function getHighRiskCases(cases: SuspicionCase[]): SuspicionCase[] {
  return cases.filter(c => c.riskLevel === 'high');
}

/**
 * 获取中风险患者列表
 * @param cases 挂床嫌疑个案列表
 * @returns 中风险个案列表
 */
export function getMediumRiskCases(cases: SuspicionCase[]): SuspicionCase[] {
  return cases.filter(c => c.riskLevel === 'medium');
}

/**
 * 获取低风险患者列表
 * @param cases 挂床嫌疑个案列表
 * @returns 低风险个案列表
 */
export function getLowRiskCases(cases: SuspicionCase[]): SuspicionCase[] {
  return cases.filter(c => c.riskLevel === 'low');
}

/**
 * 计算平均嫌疑时长（小时）
 * @param cases 挂床嫌疑个案列表
 * @returns 平均嫌疑时长
 */
export function calculateAverageSuspicionHours(cases: SuspicionCase[]): number {
  if (cases.length === 0) return 0;

  let totalHours = 0;
  let count = 0;

  for (const c of cases) {
    for (const period of c.suspicionPeriods) {
      totalHours += period.hours;
      count++;
    }
  }

  return count > 0 ? Math.round((totalHours / count) * 10) / 10 : 0;
}

/**
 * 获取嫌疑最严重的科室
 * @param cases 挂床嫌疑个案列表
 * @returns 嫌疑最严重的科室统计
 */
export function getWorstDepartment(cases: SuspicionCase[]): DepartmentStats | null {
  const distribution = calculateDepartmentDistribution(cases);
  if (distribution.length === 0) return null;

  // 返回嫌疑比例最高的科室
  return distribution[0];
}
