/**
 * 统计分析模块单元测试
 */

import {
  calculateDepartmentDistribution,
  classifyRiskLevels,
  estimateFinancialImpact,
  generateSummary,
  getHighRiskCases,
  getMediumRiskCases,
  getLowRiskCases,
  calculateAverageSuspicionHours,
  getWorstDepartment
} from '../src/engine/stats';
import { SuspicionCase, SuspicionPeriod } from '../src/types';

describe('统计分析模块', () => {
  // 创建测试用的嫌疑个案数据
  const createSuspicionCase = (overrides: Partial<SuspicionCase> = {}): SuspicionCase => ({
    patientId: 'P001',
    admissionDate: new Date('2024-01-01'),
    dischargeDate: new Date('2024-01-10'),
    suspicionPeriods: [{ start: new Date('2024-01-03'), end: new Date('2024-01-05'), hours: 48 }],
    confidenceScore: 0.8,
    evidenceSummary: 'Test evidence',
    riskLevel: 'medium',
    department: '内科',
    ...overrides
  });

  describe('calculateDepartmentDistribution', () => {
    it('应正确计算科室分布', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', department: '内科', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', department: '内科', riskLevel: 'low' }),
        createSuspicionCase({ patientId: 'P003', department: '外科', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P004', department: '外科', riskLevel: 'medium' }),
      ];

      const result = calculateDepartmentDistribution(cases);

      expect(result).toHaveLength(2);

      const internal = result.find(d => d.department === '内科');
      expect(internal).toBeDefined();
      expect(internal!.totalPatients).toBe(2);
      expect(internal!.suspicionCases).toBe(1); // high risk only

      const surgery = result.find(d => d.department === '外科');
      expect(surgery).toBeDefined();
      expect(surgery!.totalPatients).toBe(2);
      expect(surgery!.suspicionCases).toBe(2); // high + medium
    });

    it('应正确处理未知科室', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ department: undefined }),
        createSuspicionCase({ department: '内科' }),
      ];

      const result = calculateDepartmentDistribution(cases);

      expect(result).toHaveLength(2);
      const unknown = result.find(d => d.department === '未知科室');
      expect(unknown).toBeDefined();
      expect(unknown!.totalPatients).toBe(1);
    });

    it('应正确计算百分比', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', department: '内科', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', department: '内科', riskLevel: 'low' }),
      ];

      const result = calculateDepartmentDistribution(cases);
      const internal = result.find(d => d.department === '内科')!;

      expect(internal.percentage).toBe(50); // 1 out of 2 = 50%
    });

    it('应按嫌疑比例降序排列', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', department: '内科', riskLevel: 'low' }),
        createSuspicionCase({ patientId: 'P002', department: '外科', riskLevel: 'high' }),
      ];

      const result = calculateDepartmentDistribution(cases);

      expect(result[0].department).toBe('外科'); // 100% suspicion
      expect(result[1].department).toBe('内科'); // 0% suspicion
    });

    it('应处理空数组', () => {
      const result = calculateDepartmentDistribution([]);
      expect(result).toHaveLength(0);
    });
  });

  describe('classifyRiskLevels', () => {
    it('应正确分类风险等级', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P003', riskLevel: 'medium' }),
        createSuspicionCase({ patientId: 'P004', riskLevel: 'low' }),
      ];

      const result = classifyRiskLevels(cases);

      expect(result.high).toBe(2);
      expect(result.medium).toBe(1);
      expect(result.low).toBe(1);
    });

    it('应处理空数组', () => {
      const result = classifyRiskLevels([]);
      expect(result).toEqual({ high: 0, medium: 0, low: 0 });
    });
  });

  describe('estimateFinancialImpact', () => {
    it('应正确估算财务影响', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({
          patientId: 'P001',
          suspicionPeriods: [
            { start: new Date('2024-01-03'), end: new Date('2024-01-05'), hours: 48 }
          ]
        }),
      ];

      const result = estimateFinancialImpact(cases, 500);

      expect(result.estimatedDays).toBe(2); // 48 hours = 2 days
      expect(result.estimatedCost).toBe(1000); // 2 days * 500
      expect(result.avgDailyCost).toBe(500);
    });

    it('应处理多个嫌疑时段', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({
          patientId: 'P001',
          suspicionPeriods: [
            { start: new Date('2024-01-03'), end: new Date('2024-01-04'), hours: 24 },
            { start: new Date('2024-01-05'), end: new Date('2024-01-06'), hours: 24 }
          ]
        }),
      ];

      const result = estimateFinancialImpact(cases, 1000);

      expect(result.estimatedDays).toBe(2); // 24 + 24 hours = 48 hours = 2 days
      expect(result.estimatedCost).toBe(2000); // 2 days * 1000
    });

    it('应处理空数组', () => {
      const result = estimateFinancialImpact([], 500);

      expect(result.estimatedDays).toBe(0);
      expect(result.estimatedCost).toBe(0);
    });
  });

  describe('generateSummary', () => {
    it('应生成完整报告摘要', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', department: '内科', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', department: '内科', riskLevel: 'medium' }),
        createSuspicionCase({ patientId: 'P003', department: '外科', riskLevel: 'low' }),
      ];

      const result = generateSummary(cases, 500);

      expect(result.totalPatients).toBe(3);
      expect(result.highRisk).toBe(1);
      expect(result.mediumRisk).toBe(1);
      expect(result.lowRisk).toBe(1);
      expect(result.departmentDistribution).toHaveLength(2);
      expect(result.riskDistribution).toEqual({ high: 1, medium: 1, low: 1 });
      expect(result.financialImpact).toBeDefined();
    });

    it('应处理空数组', () => {
      const result = generateSummary([], 500);

      expect(result.totalPatients).toBe(0);
      expect(result.highRisk).toBe(0);
      expect(result.mediumRisk).toBe(0);
      expect(result.lowRisk).toBe(0);
      expect(result.departmentDistribution).toHaveLength(0);
    });
  });

  describe('getHighRiskCases', () => {
    it('应返回所有高风险个案', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', riskLevel: 'medium' }),
        createSuspicionCase({ patientId: 'P003', riskLevel: 'high' }),
      ];

      const result = getHighRiskCases(cases);

      expect(result).toHaveLength(2);
      expect(result.map(c => c.patientId)).toEqual(['P001', 'P003']);
    });
  });

  describe('getMediumRiskCases', () => {
    it('应返回所有中风险个案', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', riskLevel: 'medium' }),
      ];

      const result = getMediumRiskCases(cases);

      expect(result).toHaveLength(1);
      expect(result[0].patientId).toBe('P002');
    });
  });

  describe('getLowRiskCases', () => {
    it('应返回所有低风险个案', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', riskLevel: 'low' }),
        createSuspicionCase({ patientId: 'P002', riskLevel: 'medium' }),
      ];

      const result = getLowRiskCases(cases);

      expect(result).toHaveLength(1);
      expect(result[0].patientId).toBe('P001');
    });
  });

  describe('calculateAverageSuspicionHours', () => {
    it('应正确计算平均嫌疑时长', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({
          patientId: 'P001',
          suspicionPeriods: [
            { start: new Date('2024-01-03'), end: new Date('2024-01-04'), hours: 24 }
          ]
        }),
        createSuspicionCase({
          patientId: 'P002',
          suspicionPeriods: [
            { start: new Date('2024-01-03'), end: new Date('2024-01-05'), hours: 48 }
          ]
        }),
      ];

      const result = calculateAverageSuspicionHours(cases);

      expect(result).toBe(36); // (24 + 48) / 2 = 36
    });

    it('应处理空数组', () => {
      const result = calculateAverageSuspicionHours([]);
      expect(result).toBe(0);
    });

    it('应处理无嫌疑时段的个案', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({
          patientId: 'P001',
          suspicionPeriods: []
        }),
      ];

      const result = calculateAverageSuspicionHours(cases);
      expect(result).toBe(0);
    });
  });

  describe('getWorstDepartment', () => {
    it('应返回嫌疑最严重的科室', () => {
      const cases: SuspicionCase[] = [
        createSuspicionCase({ patientId: 'P001', department: '内科', riskLevel: 'high' }),
        createSuspicionCase({ patientId: 'P002', department: '外科', riskLevel: 'low' }),
      ];

      const result = getWorstDepartment(cases);

      expect(result).toBeDefined();
      expect(result!.department).toBe('内科');
    });

    it('应处理空数组', () => {
      const result = getWorstDepartment([]);
      expect(result).toBeNull();
    });
  });
});
