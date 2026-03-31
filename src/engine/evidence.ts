/**
 * 存在证据提取引擎
 * 将各数据源的时间点转换为患者在院/离院证据
 */

import type {
  DataBundle,
  PresenceEvidence,
  PatientSource,
  HospitalizationStay,
  NursingRecord,
  IVRecord,
  MealRecord,
  DoorAccessRecord,
} from '../types.js';
import { PatientSource as PS } from '../types.js';

/**
 * 证据提取引擎
 */
export class EvidenceEngine {
  /**
   * 从数据包提取所有患者的所有存在证据
   * @param data 数据包
   * @returns 患者ID → 证据列表的映射
   */
  extractEvidence(data: DataBundle): Map<string, PresenceEvidence[]> {
    const evidenceMap = new Map<string, PresenceEvidence[]>();

    // 提取护理记录证据
    for (const record of data.nursing) {
      this.addEvidence(evidenceMap, record.patientId, {
        source: PS.NURSING,
        timestamp: record.recordTime,
        inHospital: true, // 护理记录证明患者在院
      });
    }

    // 提取输液记录证据
    for (const record of data.iv) {
      this.addEvidence(evidenceMap, record.patientId, {
        source: PS.IV,
        timestamp: record.executionTime,
        inHospital: true, // 输液记录证明患者在院
      });
    }

    // 提取膳食记录证据
    for (const record of data.meal) {
      this.addEvidence(evidenceMap, record.patientId, {
        source: PS.MEAL,
        timestamp: record.mealTime,
        inHospital: true, // 膳食记录证明患者在院
      });
    }

    // 提取门禁记录证据
    for (const record of data.door) {
      this.addEvidence(evidenceMap, record.patientId, {
        source: PS.DOOR,
        timestamp: record.accessTime,
        inHospital: true, // 门禁刷卡证明患者在院（或在院区内）
      });
    }

    // 对每个患者的证据按时间排序
    for (const [patientId, evidenceList] of evidenceMap) {
      evidenceList.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      evidenceMap.set(patientId, evidenceList);
    }

    return evidenceMap;
  }

  /**
   * 添加证据到映射表
   */
  private addEvidence(
    map: Map<string, PresenceEvidence[]>,
    patientId: string,
    evidence: PresenceEvidence
  ): void {
    if (!map.has(patientId)) {
      map.set(patientId, []);
    }
    map.get(patientId)!.push(evidence);
  }

  /**
   * 构建患者-住院记录映射
   * @param hospitalization 住院记录
   * @returns 患者ID → 住院记录的映射
   */
  buildPatientStayMap(hospitalization: HospitalizationStay[]): Map<string, HospitalizationStay[]> {
    const stayMap = new Map<string, HospitalizationStay[]>();

    for (const stay of hospitalization) {
      if (!stayMap.has(stay.patientId)) {
        stayMap.set(stay.patientId, []);
      }
      stayMap.get(stay.patientId)!.push(stay);
    }

    // 对每个患者的住院记录按入院日期排序
    for (const [patientId, stays] of stayMap) {
      stays.sort((a, b) => a.admissionDate.getTime() - b.admissionDate.getTime());
      stayMap.set(patientId, stays);
    }

    return stayMap;
  }

  /**
   * 获取指定时间范围内的证据
   * @param patientId 患者ID
   * @param evidenceMap 证据映射
   * @param start 开始时间
   * @param end 结束时间
   * @returns 该时间范围内的证据列表
   */
  getEvidenceForPeriod(
    patientId: string,
    evidenceMap: Map<string, PresenceEvidence[]>,
    start: Date,
    end: Date
  ): PresenceEvidence[] {
    const evidence = evidenceMap.get(patientId) ?? [];
    return evidence.filter((e) => e.timestamp >= start && e.timestamp <= end);
  }

  /**
   * 获取指定时间范围内的证据（按数据来源分组）
   * @param patientId 患者ID
   * @param evidenceMap 证据映射
   * @param start 开始时间
   * @param end 结束时间
   * @returns 各数据来源的证据计数
   */
  getEvidenceCountBySource(
    patientId: string,
    evidenceMap: Map<string, PresenceEvidence[]>,
    start: Date,
    end: Date
  ): Map<PatientSource, number> {
    const evidence = this.getEvidenceForPeriod(patientId, evidenceMap, start, end);
    const countMap = new Map<PatientSource, number>();

    for (const source of Object.values(PS)) {
      countMap.set(source, 0);
    }

    for (const e of evidence) {
      countMap.set(e.source, (countMap.get(e.source) ?? 0) + 1);
    }

    return countMap;
  }

  /**
   * 获取患者最近的证据时间点
   * @param patientId 患者ID
   * @param evidenceMap 证据映射
   * @param beforeTime 在此时间之前的证据
   * @returns 最近的证据（若无则返回 null）
   */
  getLatestEvidenceBefore(
    patientId: string,
    evidenceMap: Map<string, PresenceEvidence[]>,
    beforeTime: Date
  ): PresenceEvidence | null {
    const evidence = evidenceMap.get(patientId) ?? [];
    let latest: PresenceEvidence | null = null;

    for (const e of evidence) {
      if (e.timestamp <= beforeTime) {
        if (latest === null || e.timestamp > latest.timestamp) {
          latest = e;
        }
      }
    }

    return latest;
  }

  /**
   * 计算患者在院率（证据在院时间 / 总住院时长）
   * @param patientId 患者ID
   * @param evidenceMap 证据映射
   * @param stay 住院记录
   * @param checkIntervalHours 检查间隔（小时），默认4小时
   * @returns 在院率 (0-1)
   */
  calculatePresenceRate(
    patientId: string,
    evidenceMap: Map<string, PresenceEvidence[]>,
    stay: HospitalizationStay,
    checkIntervalHours: number = 4
  ): number {
    const start = stay.admissionDate.getTime();
    const end = stay.dischargeDate.getTime();
    const totalHours = (end - start) / (1000 * 60 * 60);

    if (totalHours <= 0) return 0;

    const intervals = Math.ceil(totalHours / checkIntervalHours);
    let presentIntervals = 0;

    for (let i = 0; i < intervals; i++) {
      const intervalStart = new Date(start + i * checkIntervalHours * 60 * 60 * 1000);
      const intervalEnd = new Date(
        Math.min(
          start + (i + 1) * checkIntervalHours * 60 * 60 * 1000,
          end
        )
      );

      const evidenceInInterval = this.getEvidenceForPeriod(
        patientId,
        evidenceMap,
        intervalStart,
        intervalEnd
      );

      // 如果该时间窗口内有任意证据，认为患者在院
      if (evidenceInInterval.length > 0) {
        presentIntervals++;
      }
    }

    return presentIntervals / intervals;
  }

  /**
   * 获取有证据支持的所有患者ID列表
   * @param evidenceMap 证据映射
   * @returns 患者ID数组
   */
  getPatientsWithEvidence(evidenceMap: Map<string, PresenceEvidence[]>): string[] {
    return Array.from(evidenceMap.keys());
  }

  /**
   * 统计证据来源覆盖情况
   * @param evidenceMap 证据映射
   * @returns 各来源的患者数量
   */
  getSourceCoverage(evidenceMap: Map<string, PresenceEvidence[]>): Record<PatientSource, number> {
    const coverage: Record<PatientSource, number> = {
      [PS.NURSING]: 0,
      [PS.IV]: 0,
      [PS.MEAL]: 0,
      [PS.DOOR]: 0,
    };

    for (const [patientId, evidenceList] of evidenceMap) {
      const sources = new Set(evidenceList.map((e) => e.source));
      for (const source of sources) {
        coverage[source]++;
      }
    }

    return coverage;
  }
}

export default EvidenceEngine;
