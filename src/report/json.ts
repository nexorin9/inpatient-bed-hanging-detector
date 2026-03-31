/**
 * 住院挂床检测器 - JSON 报告导出器
 */

import * as fs from 'fs';
import * as path from 'path';
import type { SuspicionCase, ReportSummary } from '../types.js';

/**
 * JSON 报告导出
 * @param cases 挂床嫌疑个案列表
 * @param summary 报告摘要
 * @param outputPath 输出文件路径
 */
export function exportToJSON(cases: SuspicionCase[], summary: ReportSummary, outputPath: string): void {
  // 准备导出数据结构
  const reportData = {
    generateTime: new Date().toISOString(),
    summary,
    cases: cases.map((c) => ({
      patientId: c.patientId,
      admissionDate: c.admissionDate instanceof Date ? c.admissionDate.toISOString() : c.admissionDate,
      dischargeDate: c.dischargeDate instanceof Date ? c.dischargeDate.toISOString() : c.dischargeDate,
      department: c.department,
      riskLevel: c.riskLevel,
      confidenceScore: c.confidenceScore,
      suspicionPeriods: c.suspicionPeriods.map((p: { start: Date | string; end: Date | string; hours: number; reason?: string }) => ({
        start: p.start instanceof Date ? p.start.toISOString() : p.start,
        end: p.end instanceof Date ? p.end.toISOString() : p.end,
        hours: p.hours,
        reason: p.reason
      })),
      evidenceSummary: c.evidenceSummary
    }))
  };

  // 确保输出目录存在
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 格式化输出（缩进2空格）
  const jsonContent = JSON.stringify(reportData, null, 2);

  // 写入文件
  fs.writeFileSync(outputPath, jsonContent, 'utf-8');
}

export default exportToJSON;
