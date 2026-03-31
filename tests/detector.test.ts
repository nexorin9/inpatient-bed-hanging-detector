/**
 * 挂床检测规则引擎 - 单元测试
 */

import { GhostBedDetector, DEFAULT_CONFIG } from '../src/engine/detector.js';
import type {
  HospitalizationStay,
  PresenceEvidence,
  PatientSource,
} from '../src/types.js';
import { PatientSource as PS } from '../src/types.js';

describe('GhostBedDetector', () => {
  let detector: GhostBedDetector;

  beforeEach(() => {
    detector = new GhostBedDetector();
  });

  describe('detectSuspicionCases', () => {
    it('应返回空数组当无住院记录', () => {
      const result = detector.detectSuspicionCases([], new Map());
      expect(result).toEqual([]);
    });

    it('应返回空数组当无挂床嫌疑（证据充足）', () => {
      const stay: HospitalizationStay = {
        patientId: 'P001',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidenceMap = new Map<string, PresenceEvidence[]>();
      evidenceMap.set('P001', [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T02:00:00'), inHospital: true },
        { source: PS.IV, timestamp: new Date('2024-01-01T04:00:00'), inHospital: true },
        { source: PS.MEAL, timestamp: new Date('2024-01-01T06:00:00'), inHospital: true },
        { source: PS.DOOR, timestamp: new Date('2024-01-01T08:00:00'), inHospital: true },
        { source: PS.NURSING, timestamp: new Date('2024-01-01T10:00:00'), inHospital: true },
      ]);

      const result = detector.detectSuspicionCases([stay], evidenceMap);
      expect(result).toEqual([]);
    });

    it('应检测到挂床嫌疑（证据稀疏）', () => {
      const stay: HospitalizationStay = {
        patientId: 'P002',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidenceMap = new Map<string, PresenceEvidence[]>();
      // 只有一条护理记录，跨越12小时无其他证据
      evidenceMap.set('P002', [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
      ]);

      const result = detector.detectSuspicionCases([stay], evidenceMap);
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].patientId).toBe('P002');
      expect(result[0].riskLevel).toBe('high');
    });

    it('应按置信度降序排序', () => {
      const stays: HospitalizationStay[] = [
        {
          patientId: 'P003',
          admissionDate: new Date('2024-01-01T00:00:00'),
          dischargeDate: new Date('2024-01-01T12:00:00'),
        },
        {
          patientId: 'P004',
          admissionDate: new Date('2024-01-01T00:00:00'),
          dischargeDate: new Date('2024-01-01T12:00:00'),
        },
      ];

      const evidenceMap = new Map<string, PresenceEvidence[]>();
      // P003 有一些证据
      evidenceMap.set('P003', [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
        { source: PS.NURSING, timestamp: new Date('2024-01-01T06:00:00'), inHospital: true },
      ]);
      // P004 完全没有证据
      evidenceMap.set('P004', []);

      const result = detector.detectSuspicionCases(stays, evidenceMap);
      expect(result[0].patientId).toBe('P004'); // 置信度最高（无证据）
    });
  });

  describe('checkContinuousAbsence', () => {
    it('应识别连续缺席时段', () => {
      const stay: HospitalizationStay = {
        patientId: 'P005',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidence: PresenceEvidence[] = [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
        // 8小时间隔
        { source: PS.NURSING, timestamp: new Date('2024-01-01T08:00:00'), inHospital: true },
      ];

      const periods = detector.checkContinuousAbsence(stay, evidence);
      expect(periods.length).toBeGreaterThan(0);
    });

    it('应返回空数组当证据连续', () => {
      const stay: HospitalizationStay = {
        patientId: 'P006',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidence: PresenceEvidence[] = [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
        { source: PS.IV, timestamp: new Date('2024-01-01T01:00:00'), inHospital: true },
        { source: PS.MEAL, timestamp: new Date('2024-01-01T02:00:00'), inHospital: true },
        { source: PS.NURSING, timestamp: new Date('2024-01-01T03:00:00'), inHospital: true },
      ];

      const periods = detector.checkContinuousAbsence(stay, evidence);
      expect(periods.length).toBe(0);
    });
  });

  describe('calculateConfidenceScore', () => {
    it('应返回1.0当无证据', () => {
      const stay: HospitalizationStay = {
        patientId: 'P007',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const score = detector.calculateConfidenceScore([], stay);
      expect(score).toBe(1.0);
    });

    it('应返回较低分数当证据稀疏', () => {
      const stay: HospitalizationStay = {
        patientId: 'P008',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidence: PresenceEvidence[] = [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
      ];

      const score = detector.calculateConfidenceScore(evidence, stay);
      expect(score).toBeLessThan(1.0);
    });

    it('应返回较高分数当证据充足且多源', () => {
      const stay: HospitalizationStay = {
        patientId: 'P009',
        admissionDate: new Date('2024-01-01T00:00:00'),
        dischargeDate: new Date('2024-01-01T12:00:00'),
      };

      const evidence: PresenceEvidence[] = [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T00:00:00'), inHospital: true },
        { source: PS.IV, timestamp: new Date('2024-01-01T02:00:00'), inHospital: true },
        { source: PS.MEAL, timestamp: new Date('2024-01-01T04:00:00'), inHospital: true },
        { source: PS.DOOR, timestamp: new Date('2024-01-01T06:00:00'), inHospital: true },
        { source: PS.NURSING, timestamp: new Date('2024-01-01T08:00:00'), inHospital: true },
        { source: PS.IV, timestamp: new Date('2024-01-01T10:00:00'), inHospital: true },
      ];

      const score = detector.calculateConfidenceScore(evidence, stay);
      expect(score).toBeGreaterThan(0.5);
    });
  });

  describe('crossValidate', () => {
    it('应在多个数据源确认时返回true', () => {
      const evidenceMap = new Map<string, PresenceEvidence[]>();
      evidenceMap.set('P010', [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T10:00:00'), inHospital: true },
        { source: PS.IV, timestamp: new Date('2024-01-01T10:30:00'), inHospital: true },
      ]);

      const result = detector.crossValidate('P010', new Date('2024-01-01T10:00:00'), evidenceMap);
      expect(result).toBe(true);
    });

    it('应在单一数据源时返回false', () => {
      const evidenceMap = new Map<string, PresenceEvidence[]>();
      evidenceMap.set('P011', [
        { source: PS.NURSING, timestamp: new Date('2024-01-01T10:00:00'), inHospital: true },
      ]);

      const result = detector.crossValidate('P011', new Date('2024-01-01T10:00:00'), evidenceMap);
      expect(result).toBe(false);
    });
  });

  describe('getAbsenceReason', () => {
    it('应正确分析全天无记录', () => {
      const period = {
        start: new Date('2024-01-01T00:00:00'),
        end: new Date('2024-01-02T00:00:00'),
        hours: 24,
      };

      const reason = detector.getAbsenceReason(period, new Set());
      expect(reason).toContain('全天无任何记录');
    });

    it('应正确分析仅有单一数据源', () => {
      const period = {
        start: new Date('2024-01-01T00:00:00'),
        end: new Date('2024-01-01T06:00:00'),
        hours: 6,
      };

      const reason = detector.getAbsenceReason(period, new Set([PS.NURSING]));
      expect(reason).toContain('单一数据源');
    });
  });

  describe('配置覆盖', () => {
    it('应使用自定义配置', () => {
      const customConfig = {
        consecutiveHoursAbsent: 12,
        confidenceThresholdHigh: 0.8,
      };

      const customDetector = new GhostBedDetector(customConfig);
      const config = customDetector.getConfig();

      expect(config.consecutiveHoursAbsent).toBe(12);
      expect(config.confidenceThresholdHigh).toBe(0.8);
      expect(config.confidenceThresholdMedium).toBe(DEFAULT_CONFIG.confidenceThresholdMedium); // 默认值
    });
  });
});
