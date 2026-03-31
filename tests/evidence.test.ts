/**
 * 存在证据提取引擎 - 单元测试
 */

import { EvidenceEngine } from '../src/engine/evidence.js';
import { PatientSource } from '../src/types.js';
import type { DataBundle, HospitalizationStay } from '../src/types.js';

describe('EvidenceEngine', () => {
  let engine: EvidenceEngine;

  beforeEach(() => {
    engine = new EvidenceEngine();
  });

  describe('extractEvidence', () => {
    it('应从护理记录提取证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T14:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('P001')).toBe(true);
      const evidence = result.get('P001')!;
      expect(evidence).toHaveLength(2);
      expect(evidence[0].source).toBe(PatientSource.NURSING);
      expect(evidence[0].inHospital).toBe(true);
    });

    it('应从输液记录提取证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [
          { patientId: 'P002', executionTime: new Date('2024-01-15T09:00:00') },
        ],
        meal: [],
        door: [],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('P002')).toBe(true);
      const evidence = result.get('P002')!;
      expect(evidence).toHaveLength(1);
      expect(evidence[0].source).toBe(PatientSource.IV);
    });

    it('应从膳食记录提取证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [],
        meal: [
          { patientId: 'P003', mealTime: new Date('2024-01-15T07:30:00'), mealType: '早餐' },
        ],
        door: [],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('P003')).toBe(true);
      const evidence = result.get('P003')!;
      expect(evidence).toHaveLength(1);
      expect(evidence[0].source).toBe(PatientSource.MEAL);
    });

    it('应从门禁记录提取证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [],
        meal: [],
        door: [
          { patientId: 'P004', accessTime: new Date('2024-01-15T08:30:00'), doorId: '住院部入口' },
        ],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('P004')).toBe(true);
      const evidence = result.get('P004')!;
      expect(evidence).toHaveLength(1);
      expect(evidence[0].source).toBe(PatientSource.DOOR);
    });

    it('应合并多个数据源的证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P005', recordTime: new Date('2024-01-15T08:00:00') },
        ],
        iv: [
          { patientId: 'P005', executionTime: new Date('2024-01-15T09:00:00') },
        ],
        meal: [
          { patientId: 'P005', mealTime: new Date('2024-01-15T12:00:00') },
        ],
        door: [
          { patientId: 'P005', accessTime: new Date('2024-01-15T08:30:00') },
        ],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('P005')).toBe(true);
      const evidence = result.get('P005')!;
      expect(evidence).toHaveLength(4);

      // 验证按时间排序
      for (let i = 1; i < evidence.length; i++) {
        expect(evidence[i].timestamp.getTime()).toBeGreaterThanOrEqual(
          evidence[i - 1].timestamp.getTime()
        );
      }
    });

    it('应处理空数据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [],
        meal: [],
        door: [],
      };

      const result = engine.extractEvidence(data);

      expect(result.size).toBe(0);
    });

    it('应正确处理无患者ID的记录', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: '', recordTime: new Date('2024-01-15T08:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const result = engine.extractEvidence(data);

      expect(result.has('')).toBe(true);
      expect(result.get('')!).toHaveLength(1);
    });
  });

  describe('buildPatientStayMap', () => {
    it('应正确构建患者-住院记录映射', () => {
      const hospitalization: HospitalizationStay[] = [
        {
          patientId: 'P001',
          admissionDate: new Date('2024-01-01'),
          dischargeDate: new Date('2024-01-10'),
          department: '内科',
        },
        {
          patientId: 'P002',
          admissionDate: new Date('2024-01-05'),
          dischargeDate: new Date('2024-01-15'),
          department: '外科',
        },
      ];

      const result = engine.buildPatientStayMap(hospitalization);

      expect(result.size).toBe(2);
      expect(result.get('P001')).toHaveLength(1);
      expect(result.get('P002')).toHaveLength(1);
      expect(result.get('P001')![0].department).toBe('内科');
    });

    it('应处理同一患者多次住院', () => {
      const hospitalization: HospitalizationStay[] = [
        {
          patientId: 'P001',
          admissionDate: new Date('2024-01-01'),
          dischargeDate: new Date('2024-01-10'),
        },
        {
          patientId: 'P001',
          admissionDate: new Date('2024-02-01'),
          dischargeDate: new Date('2024-02-15'),
        },
      ];

      const result = engine.buildPatientStayMap(hospitalization);

      expect(result.get('P001')).toHaveLength(2);
      // 验证按入院日期排序
      expect(result.get('P001')![0].admissionDate).toEqual(new Date('2024-01-01'));
      expect(result.get('P001')![1].admissionDate).toEqual(new Date('2024-02-01'));
    });
  });

  describe('getEvidenceForPeriod', () => {
    it('应返回指定时间范围内的证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T20:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-16T08:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const result = engine.getEvidenceForPeriod(
        'P001',
        evidenceMap,
        new Date('2024-01-15T00:00:00'),
        new Date('2024-01-15T23:59:59')
      );

      expect(result).toHaveLength(2);
    });

    it('应返回空数组当无证据时', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const result = engine.getEvidenceForPeriod(
        'P999',
        evidenceMap,
        new Date('2024-01-15T00:00:00'),
        new Date('2024-01-15T23:59:59')
      );

      expect(result).toHaveLength(0);
    });
  });

  describe('getEvidenceCountBySource', () => {
    it('应正确统计各来源证据数量', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T14:00:00') },
        ],
        iv: [
          { patientId: 'P001', executionTime: new Date('2024-01-15T09:00:00') },
        ],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const counts = engine.getEvidenceCountBySource(
        'P001',
        evidenceMap,
        new Date('2024-01-15T00:00:00'),
        new Date('2024-01-15T23:59:59')
      );

      expect(counts.get(PatientSource.NURSING)).toBe(2);
      expect(counts.get(PatientSource.IV)).toBe(1);
      expect(counts.get(PatientSource.MEAL)).toBe(0);
      expect(counts.get(PatientSource.DOOR)).toBe(0);
    });
  });

  describe('getLatestEvidenceBefore', () => {
    it('应返回指定时间之前的最近证据', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T14:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const result = engine.getLatestEvidenceBefore(
        'P001',
        evidenceMap,
        new Date('2024-01-15T12:00:00')
      );

      expect(result).not.toBeNull();
      expect(result!.timestamp).toEqual(new Date('2024-01-15T08:00:00'));
    });

    it('应返回null当无之前证据时', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const result = engine.getLatestEvidenceBefore(
        'P001',
        evidenceMap,
        new Date('2024-01-14T00:00:00')
      );

      expect(result).toBeNull();
    });
  });

  describe('calculatePresenceRate', () => {
    it('应正确计算在院率', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          // 住院期间有多条护理记录
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T12:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T16:00:00') },
          { patientId: 'P001', recordTime: new Date('2024-01-15T20:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const stay: HospitalizationStay = {
        patientId: 'P001',
        admissionDate: new Date('2024-01-15T00:00:00'),
        dischargeDate: new Date('2024-01-15T23:59:59'),
      };

      // 每4小时一个窗口，共6个窗口，有4个窗口有证据
      const rate = engine.calculatePresenceRate('P001', evidenceMap, stay, 4);

      // 实际在院率应该基于有证据的间隔数
      expect(rate).toBeGreaterThan(0);
      expect(rate).toBeLessThanOrEqual(1);
    });

    it('应处理无证据的情况', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const stay: HospitalizationStay = {
        patientId: 'P001',
        admissionDate: new Date('2024-01-15T00:00:00'),
        dischargeDate: new Date('2024-01-15T23:59:59'),
      };

      const rate = engine.calculatePresenceRate('P001', evidenceMap, stay, 4);

      expect(rate).toBe(0);
    });
  });

  describe('getPatientsWithEvidence', () => {
    it('应返回有证据的患者列表', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
          { patientId: 'P002', recordTime: new Date('2024-01-15T09:00:00') },
          { patientId: 'P003', recordTime: new Date('2024-01-15T10:00:00') },
        ],
        iv: [],
        meal: [],
        door: [],
      };

      const evidenceMap = engine.extractEvidence(data);
      const patients = engine.getPatientsWithEvidence(evidenceMap);

      expect(patients).toHaveLength(3);
      expect(patients).toContain('P001');
      expect(patients).toContain('P002');
      expect(patients).toContain('P003');
    });
  });

  describe('getSourceCoverage', () => {
    it('应统计各来源覆盖的患者数', () => {
      const data: DataBundle = {
        hospitalization: [],
        nursing: [
          { patientId: 'P001', recordTime: new Date('2024-01-15T08:00:00') },
        ],
        iv: [
          { patientId: 'P001', executionTime: new Date('2024-01-15T09:00:00') },
          { patientId: 'P002', executionTime: new Date('2024-01-15T10:00:00') },
        ],
        meal: [
          { patientId: 'P001', mealTime: new Date('2024-01-15T12:00:00') },
          { patientId: 'P002', mealTime: new Date('2024-01-15T12:00:00') },
          { patientId: 'P003', mealTime: new Date('2024-01-15T12:00:00') },
        ],
        door: [
          { patientId: 'P001', accessTime: new Date('2024-01-15T08:30:00') },
          { patientId: 'P004', accessTime: new Date('2024-01-15T08:30:00') },
        ],
      };

      const evidenceMap = engine.extractEvidence(data);
      const coverage = engine.getSourceCoverage(evidenceMap);

      expect(coverage[PatientSource.NURSING]).toBe(1); // 只有 P001
      expect(coverage[PatientSource.IV]).toBe(2); // P001, P002
      expect(coverage[PatientSource.MEAL]).toBe(3); // P001, P002, P003
      expect(coverage[PatientSource.DOOR]).toBe(2); // P001, P004
    });
  });
});
