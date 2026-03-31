/**
 * 输液记录数据加载器
 * 支持 CSV/Excel 格式，自动识别列名变体
 */

import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import type { IVRecord } from '../types.js';

// 列名变体映射
const PATIENT_ID_COLUMNS = ['patientId', '患者ID', '住院号', 'patient_id', 'PatientID', 'PatientId', '病历号', '住院号'];
const EXECUTION_TIME_COLUMNS = ['executionTime', '执行时间', '输液时间', 'execution_time', 'ExecutionTime', 'Execution_Time', '输液时刻', '执行时刻', '时间'];
const MEDICATION_COLUMNS = ['medication', '药品', '药物', '药名', 'medication_name', 'Medication', '药品名称', '用药'];

/**
 * 从原始行数据中提取患者ID
 */
function extractPatientId(row: Record<string, unknown>): string {
  for (const col of PATIENT_ID_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  throw new Error(`无法识别的患者ID列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取执行时间
 */
function extractExecutionTime(row: Record<string, unknown>): Date {
  for (const col of EXECUTION_TIME_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的执行时间列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取药品名称
 */
function extractMedication(row: Record<string, unknown>): string | undefined {
  for (const col of MEDICATION_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return undefined;
}

/**
 * 解析 CSV 格式输液记录
 */
async function parseCSV(filePath: string): Promise<IVRecord[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const records: IVRecord[] = results.data.map((row) => ({
            patientId: extractPatientId(row),
            executionTime: extractExecutionTime(row),
            medication: extractMedication(row),
          }));
          resolve(records);
        } catch (err) {
          reject(err);
        }
      },
      error: (err: Error) => {
        reject(new Error(`CSV 解析失败: ${err.message}`));
      },
    });
  });
}

/**
 * 解析 Excel 格式输液记录
 */
async function parseExcel(filePath: string): Promise<IVRecord[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const worksheet = workbook.getWorksheet(1);
  if (!worksheet) {
    throw new Error(`Excel 文件中没有找到工作表: ${filePath}`);
  }

  // 获取表头
  const headerRow = worksheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell?.((cell) => {
    headers.push(String(cell.value ?? '').trim());
  });

  // 查找各列索引
  const patientIdIdx = headers.findIndex((h) => PATIENT_ID_COLUMNS.includes(h));
  const executionTimeIdx = headers.findIndex((h) => EXECUTION_TIME_COLUMNS.includes(h));
  const medicationIdx = headers.findIndex((h) => MEDICATION_COLUMNS.includes(h));

  if (patientIdIdx === -1) {
    throw new Error(`未找到患者ID列，可选列名: ${PATIENT_ID_COLUMNS.join(', ')}`);
  }
  if (executionTimeIdx === -1) {
    throw new Error(`未找到执行时间列，可选列名: ${EXECUTION_TIME_COLUMNS.join(', ')}`);
  }

  const records: IVRecord[] = [];

  worksheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return; // 跳过表头

    const patientId = String(row.getCell(patientIdIdx + 1).value ?? '').trim();
    if (!patientId) return;

    const executionTimeVal = row.getCell(executionTimeIdx + 1).value;
    let executionTime: Date;
    if (executionTimeVal instanceof Date) {
      executionTime = executionTimeVal;
    } else if (typeof executionTimeVal === 'number') {
      // Excel 日期序列号
      executionTime = new Date((executionTimeVal - 25569) * 86400 * 1000);
    } else {
      executionTime = new Date(String(executionTimeVal ?? ''));
    }

    if (isNaN(executionTime.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析时间值 "${executionTimeVal}"`);
    }

    let medication: string | undefined;
    if (medicationIdx !== -1) {
      const med = String(row.getCell(medicationIdx + 1).value ?? '').trim();
      if (med) medication = med;
    }

    records.push({ patientId, executionTime, medication });
  });

  return records;
}

/**
 * 解析输液记录文件（自动识别 CSV/Excel）
 * @param filePath 文件路径
 * @returns 输液记录数组
 */
export async function parseIVRecords(filePath: string): Promise<IVRecord[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parseCSV(filePath);
  } else if (['.xlsx', '.xls'].includes(ext)) {
    return parseExcel(filePath);
  } else {
    throw new Error(`不支持的文件格式: ${ext}，仅支持 .csv 和 .xlsx/.xls`);
  }
}

export default parseIVRecords;