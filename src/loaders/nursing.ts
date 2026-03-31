/**
 * 护理记录数据加载器
 * 支持 CSV/Excel 格式，自动识别列名变体
 */

import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import type { NursingRecord } from '../types.js';

// 列名变体映射
const PATIENT_ID_COLUMNS = ['patientId', '患者ID', '住院号', 'patient_id', 'PatientID', 'PatientId', '病历号', '住院号'];
const RECORD_TIME_COLUMNS = ['recordTime', '记录时间', '时间', 'record_time', 'RecordTime', 'Record_Time', '记录时刻', '发生时间'];
const RECORD_TYPE_COLUMNS = ['recordType', '记录类型', '类型', 'record_type', 'RecordType', '护理类型', '项目'];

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
 * 从原始行数据中提取记录时间
 */
function extractRecordTime(row: Record<string, unknown>): Date {
  for (const col of RECORD_TIME_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的记录时间列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取记录类型
 */
function extractRecordType(row: Record<string, unknown>): string | undefined {
  for (const col of RECORD_TYPE_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return undefined;
}

/**
 * 解析 CSV 格式护理记录
 */
async function parseCSV(filePath: string): Promise<NursingRecord[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const records: NursingRecord[] = results.data.map((row) => ({
            patientId: extractPatientId(row),
            recordTime: extractRecordTime(row),
            recordType: extractRecordType(row),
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
 * 解析 Excel 格式护理记录
 */
async function parseExcel(filePath: string): Promise<NursingRecord[]> {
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
  const recordTimeIdx = headers.findIndex((h) => RECORD_TIME_COLUMNS.includes(h));
  const recordTypeIdx = headers.findIndex((h) => RECORD_TYPE_COLUMNS.includes(h));

  if (patientIdIdx === -1) {
    throw new Error(`未找到患者ID列，可选列名: ${PATIENT_ID_COLUMNS.join(', ')}`);
  }
  if (recordTimeIdx === -1) {
    throw new Error(`未找到记录时间列，可选列名: ${RECORD_TIME_COLUMNS.join(', ')}`);
  }

  const records: NursingRecord[] = [];

  worksheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return; // 跳过表头

    const patientId = String(row.getCell(patientIdIdx + 1).value ?? '').trim();
    if (!patientId) return;

    const recordTimeVal = row.getCell(recordTimeIdx + 1).value;
    let recordTime: Date;
    if (recordTimeVal instanceof Date) {
      recordTime = recordTimeVal;
    } else if (typeof recordTimeVal === 'number') {
      // Excel 日期序列号
      recordTime = new Date((recordTimeVal - 25569) * 86400 * 1000);
    } else {
      recordTime = new Date(String(recordTimeVal ?? ''));
    }

    if (isNaN(recordTime.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析时间值 "${recordTimeVal}"`);
    }

    let recordType: string | undefined;
    if (recordTypeIdx !== -1) {
      const rt = String(row.getCell(recordTypeIdx + 1).value ?? '').trim();
      if (rt) recordType = rt;
    }

    records.push({ patientId, recordTime, recordType });
  });

  return records;
}

/**
 * 解析护理记录文件（自动识别 CSV/Excel）
 * @param filePath 文件路径
 * @returns 护理记录数组
 */
export async function parseNursingRecords(filePath: string): Promise<NursingRecord[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parseCSV(filePath);
  } else if (['.xlsx', '.xls'].includes(ext)) {
    return parseExcel(filePath);
  } else {
    throw new Error(`不支持的文件格式: ${ext}，仅支持 .csv 和 .xlsx/.xls`);
  }
}

export default parseNursingRecords;
