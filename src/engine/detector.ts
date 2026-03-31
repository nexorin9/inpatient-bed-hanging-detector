/**
 * 挂床检测规则引擎
 * 多源交叉验证、连续缺席时段识别、置信度评分
 */

import type {
  HospitalizationStay,
  PresenceEvidence,
  SuspicionCase,
  SuspicionPeriod,
  DetectorConfig,
  PatientSource,
} from '../types.js';
import { PatientSource as PS } from '../types.js';

/**
 * 默认检测配置
 */
export const DEFAULT_CONFIG: DetectorConfig = {
  confidenceThresholdHigh: 0.7,    // 高风险：置信度 >= 0.7
  confidenceThresholdMedium: 0.4,   // 中风险：置信度 >= 0.4
  consecutiveHoursAbsent: 6,       // 连续缺席 >= 6 小时判定为可疑
  minEvidencePoints: 2,            // 最少需要 2 个数据源的证据
};

/**
 * 挂床检测器
 */
export class GhostBedDetector {
  private config: DetectorConfig;

  constructor(config: Partial<DetectorConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * 检测所有患者的挂床嫌疑
   * @param patientStays 住院记录列表
   * @param evidenceMap 证据映射（来自 EvidenceEngine）
   * @returns 挂床嫌疑个案列表
   */
  detectSuspicionCases(
    patientStays: HospitalizationStay[],
    evidenceMap: Map<string, PresenceEvidence[]>
  ): SuspicionCase[] {
    const cases: SuspicionCase[] = [];

    for (const stay of patientStays) {
      const patientEvidence = evidenceMap.get(stay.patientId) ?? [];
      const stayEvidence = patientEvidence.filter(
        (e) => e.timestamp >= stay.admissionDate && e.timestamp <= stay.dischargeDate
      );

      // 检查连续缺席时段
      const absencePeriods = this.checkContinuousAbsence(stay, stayEvidence);

      if (absencePeriods.length > 0) {
        // 计算置信度评分
        const confidenceScore = this.calculateConfidenceScore(stayEvidence, stay);

        // 交叉验证确认
        const crossValidated = this.crossValidateAbsence(stay, absencePeriods, evidenceMap);

        // 生成证据摘要
        const evidenceSummary = this.generateEvidenceSummary(stayEvidence, absencePeriods);

        // 评估风险等级
        const riskLevel = this.assessRiskLevel(confidenceScore, crossValidated);

        cases.push({
          patientId: stay.patientId,
          admissionDate: stay.admissionDate,
          dischargeDate: stay.dischargeDate,
          suspicionPeriods: absencePeriods,
          confidenceScore,
          evidenceSummary,
          riskLevel,
          department: stay.department,
        });
      }
    }

    // 按置信度降序排序
    cases.sort((a, b) => b.confidenceScore - a.confidenceScore);

    return cases;
  }

  /**
   * 检查连续缺席时段
   * 将住院期间按数据来源分组巡视间隔，分析哪些时段没有证据
   */
  checkContinuousAbsence(
    stay: HospitalizationStay,
    evidence: PresenceEvidence[]
  ): SuspicionPeriod[] {
    const periods: SuspicionPeriod[] = [];
    const stayStart = stay.admissionDate.getTime();
    const stayEnd = stay.dischargeDate.getTime();
    const totalHours = (stayEnd - stayStart) / (1000 * 60 * 60);

    if (totalHours <= 0) {
      return periods;
    }

    // 完全无证据：整个住院期间都是嫌疑时段（最高可疑）
    if (evidence.length === 0) {
      periods.push({
        start: stay.admissionDate,
        end: stay.dischargeDate,
        hours: totalHours,
        reason: this.getAbsenceReason({ hours: totalHours }, new Set()),
      });
      return periods;
    }

    // 按时间排序证据
    const sortedEvidence = [...evidence].sort(
      (a, b) => a.timestamp.getTime() - b.timestamp.getTime()
    );

    // 检查每个证据点之间的时间间隔
    for (let i = 0; i < sortedEvidence.length - 1; i++) {
      const current = sortedEvidence[i];
      const next = sortedEvidence[i + 1];
      const gapHours =
        (next.timestamp.getTime() - current.timestamp.getTime()) / (1000 * 60 * 60);

      // 如果两个证据点之间的时间间隔超过阈值，且跨越多个数据源
      if (gapHours >= this.config.consecutiveHoursAbsent) {
        // 检查这个间隔内是否有足够多的数据源覆盖
        const sourcesInGap = this.getSourcesInGap(
          evidence,
          current.timestamp,
          next.timestamp
        );

        // 如果间隔内证据来源少于2个，认为存在可疑缺席
        if (sourcesInGap.size < 2) {
          periods.push({
            start: current.timestamp,
            end: next.timestamp,
            hours: gapHours,
            reason: this.getAbsenceReason({ hours: gapHours }, sourcesInGap),
          });
        }
      }
    }

    // 检查住院开始时段的缺席
    if (sortedEvidence.length > 0) {
      const firstEvidence = sortedEvidence[0];
      const startGapHours =
        (firstEvidence.timestamp.getTime() - stayStart) / (1000 * 60 * 60);

      if (startGapHours >= this.config.consecutiveHoursAbsent) {
        periods.unshift({
          start: stay.admissionDate,
          end: firstEvidence.timestamp,
          hours: startGapHours,
          reason: this.getAbsenceReason({ hours: startGapHours }, new Set()),
        });
      }
    }

    // 检查住院结束时的缺席
    if (sortedEvidence.length > 0) {
      const lastEvidence = sortedEvidence[sortedEvidence.length - 1];
      const endGapHours =
        (stayEnd - lastEvidence.timestamp.getTime()) / (1000 * 60 * 60);

      if (endGapHours >= this.config.consecutiveHoursAbsent) {
        periods.push({
          start: lastEvidence.timestamp,
          end: stay.dischargeDate,
          hours: endGapHours,
          reason: this.getAbsenceReason({ hours: endGapHours }, new Set()),
        });
      }
    }

    return periods;
  }

  /**
   * 获取两个时间点之间有哪些数据来源
   */
  private getSourcesInGap(
    evidence: PresenceEvidence[],
    start: Date,
    end: Date
  ): Set<PatientSource> {
    const sources = new Set<PatientSource>();
    for (const e of evidence) {
      if (e.timestamp > start && e.timestamp < end) {
        sources.add(e.source);
      }
    }
    return sources;
  }

  /**
   * 计算置信度评分
   * 基于证据覆盖率和缺席时段综合评估
   */
  calculateConfidenceScore(
    evidence: PresenceEvidence[],
    stay: HospitalizationStay
  ): number {
    const stayDuration =
      (stay.dischargeDate.getTime() - stay.admissionDate.getTime()) / (1000 * 60 * 60);

    if (stayDuration <= 0) return 0;

    // 按时间排序
    const sortedEvidence = [...evidence].sort(
      (a, b) => a.timestamp.getTime() - b.timestamp.getTime()
    );

    if (sortedEvidence.length === 0) {
      return 1.0; // 无任何证据，置信度最高
    }

    // 计算有证据覆盖的时间段
    let coveredHours = 0;
    for (let i = 0; i < sortedEvidence.length - 1; i++) {
      const gapHours =
        (sortedEvidence[i + 1].timestamp.getTime() -
          sortedEvidence[i].timestamp.getTime()) /
        (1000 * 60 * 60);

      // 如果间隔小于阈值，认为这段时间被覆盖
      if (gapHours < this.config.consecutiveHoursAbsent) {
        coveredHours += gapHours;
      }
    }

    // 考虑首尾未覆盖时段
    const firstGap =
      (sortedEvidence[0].timestamp.getTime() - stay.admissionDate.getTime()) /
      (1000 * 60 * 60);
    const lastGap =
      (stay.dischargeDate.getTime() -
        sortedEvidence[sortedEvidence.length - 1].timestamp.getTime()) /
      (1000 * 60 * 60);

    if (firstGap < this.config.consecutiveHoursAbsent) {
      coveredHours += firstGap;
    }
    if (lastGap < this.config.consecutiveHoursAbsent) {
      coveredHours += lastGap;
    }

    // 置信度 = 有覆盖时间 / 总住院时间
    const baseScore = Math.min(coveredHours / stayDuration, 1.0);

    // 数据来源多样性加权
    const sources = new Set(evidence.map((e) => e.source));
    const sourceBonus = (sources.size / 4) * 0.2; // 最多 +0.2

    // 证据点数量加权（证据越多越可靠）
    const evidenceBonus = Math.min(evidence.length / 20, 1.0) * 0.1; // 最多 +0.1

    return Math.min(baseScore + sourceBonus + evidenceBonus, 1.0);
  }

  /**
   * 交叉验证：在指定时间点，至少2个数据源确认在院/离院
   */
  crossValidate(
    patientId: string,
    timestamp: Date,
    evidenceMap: Map<string, PresenceEvidence[]>
  ): boolean {
    const patientEvidence = evidenceMap.get(patientId) ?? [];
    const nearbyEvidence = patientEvidence.filter((e) => {
      const diff = Math.abs(e.timestamp.getTime() - timestamp.getTime());
      return diff <= 2 * 60 * 60 * 1000; // 2小时内
    });

    const sources = new Set(nearbyEvidence.map((e) => e.source));
    return sources.size >= 2;
  }

  /**
   * 交叉验证缺席时段（多数据源确认离院）
   */
  private crossValidateAbsence(
    stay: HospitalizationStay,
    absencePeriods: SuspicionPeriod[],
    evidenceMap: Map<string, PresenceEvidence[]>
  ): boolean {
    if (absencePeriods.length === 0) return false;

    for (const period of absencePeriods) {
      // 检查缺席时段内是否有证据（不应该有）
      const periodEvidence = this.getEvidenceForPeriod(
        stay.patientId,
        evidenceMap,
        period.start,
        period.end
      );

      // 如果缺席时段内有证据，说明可能是正常离院（如检查、手术等）
      if (periodEvidence.length > 0) {
        const sources = new Set(periodEvidence.map((e) => e.source));
        // 如果有多个来源的证据，说明可能是正常的医疗活动
        if (sources.size >= 2) {
          return false; // 可能是正常的医疗活动，不是挂床
        }
      }
    }

    return true; // 所有缺席时段都缺少多源证据确认
  }

  /**
   * 获取指定时间范围内的证据
   */
  private getEvidenceForPeriod(
    patientId: string,
    evidenceMap: Map<string, PresenceEvidence[]>,
    start: Date,
    end: Date
  ): PresenceEvidence[] {
    const patientEvidence = evidenceMap.get(patientId) ?? [];
    return patientEvidence.filter(
      (e) => e.timestamp >= start && e.timestamp <= end
    );
  }

  /**
   * 分析缺席可能原因
   */
  getAbsenceReason(period: { hours: number }, sourcesInGap: Set<PatientSource>): string {
    const hours = period.hours;
    const sourceCount = sourcesInGap.size;

    if (hours >= 24) {
      if (sourceCount === 0) {
        return '全天无任何记录，极可能挂床';
      }
      return '整天缺少多源数据验证';
    }

    if (hours >= 12) {
      if (sourceCount === 0) {
        return '半天以上无记录';
      }
      if (sourceCount === 1) {
        return '仅有单一数据源，可能是挂床';
      }
      return '多源数据覆盖不足';
    }

    if (sourceCount === 0) {
      return '数小时无任何记录';
    }

    if (sourceCount === 1) {
      return '仅有单一数据源，交叉验证不足';
    }

    return '数据覆盖稀疏';
  }

  /**
   * 生成证据摘要
   */
  private generateEvidenceSummary(
    evidence: PresenceEvidence[],
    absencePeriods: SuspicionPeriod[]
  ): string {
    const sourceCount = new Set(evidence.map((e) => e.source)).size;
    const totalHours = absencePeriods.reduce((sum, p) => sum + p.hours, 0);

    const reasons = absencePeriods
      .map((p) => p.reason)
      .filter((r): r is string => r !== undefined);

    let summary = `共${evidence.length}条证据，覆盖${sourceCount}个数据源。`;

    if (absencePeriods.length > 0) {
      summary += `发现${absencePeriods.length}段可疑缺席，累计${totalHours.toFixed(1)}小时。`;
    }

    if (reasons.length > 0) {
      const uniqueReasons = [...new Set(reasons)];
      summary += `缺席原因：${uniqueReasons.join('；')}。`;
    }

    return summary;
  }

  /**
   * 评估风险等级
   */
  private assessRiskLevel(
    confidenceScore: number,
    crossValidated: boolean
  ): 'high' | 'medium' | 'low' {
    if (confidenceScore >= this.config.confidenceThresholdHigh && crossValidated) {
      return 'high';
    }

    if (confidenceScore >= this.config.confidenceThresholdMedium) {
      return 'medium';
    }

    return 'low';
  }

  /**
   * 获取检测配置
   */
  getConfig(): DetectorConfig {
    return { ...this.config };
  }
}

export default GhostBedDetector;
