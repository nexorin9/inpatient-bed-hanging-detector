/**
 * 门禁记录数据加载器
 * 支持 CSV/Excel 格式，自动识别列名变体
 */

import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import type { DoorAccessRecord } from '../types.js';

// 列名变体映射
const PATIENT_ID_COLUMNS = ['patientId', '患者ID', '住院号', 'patient_id', 'PatientID', 'PatientId', '病历号'];
const ACCESS_TIME_COLUMNS = ['accessTime', '刷卡时间', '通行时间', 'access_time', 'AccessTime', 'Access_Time', '发生时间', '时刻', '通过时间'];
const DOOR_ID_COLUMNS = ['doorId', '门禁点', '区域', 'door_id', 'DoorId', 'Door_ID', '门禁编号', '地点', '门禁名称', '通道名称'];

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
 * 从原始行数据中提取刷卡时间
 */
function extractAccessTime(row: Record<string, unknown>): Date {
  for (const col of ACCESS_TIME_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的刷卡时间列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取门禁点
 */
function extractDoorId(row: Record<string, unknown>): string | undefined {
  for (const col of DOOR_ID_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return undefined;
}

/**
 * 解析 CSV 格式门禁记录
 */
async function parseCSV(filePath: string): Promise<DoorAccessRecord[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const records: DoorAccessRecord[] = results.data.map((row) => ({
            patientId: extractPatientId(row),
            accessTime: extractAccessTime(row),
            doorId: extractDoorId(row),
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
 * 解析 Excel 格式门禁记录
 */
async function parseExcel(filePath: string): Promise<DoorAccessRecord[]> {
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
  const accessTimeIdx = headers.findIndex((h) => ACCESS_TIME_COLUMNS.includes(h));
  const doorIdIdx = headers.findIndex((h) => DOOR_ID_COLUMNS.includes(h));

  if (patientIdIdx === -1) {
    throw new Error(`未找到患者ID列，可选列名: ${PATIENT_ID_COLUMNS.join(', ')}`);
  }
  if (accessTimeIdx === -1) {
    throw new Error(`未找到刷卡时间列，可选列名: ${ACCESS_TIME_COLUMNS.join(', ')}`);
  }

  const records: DoorAccessRecord[] = [];

  worksheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return; // 跳过表头

    const patientId = String(row.getCell(patientIdIdx + 1).value ?? '').trim();
    if (!patientId) return;

    const accessTimeVal = row.getCell(accessTimeIdx + 1).value;
    let accessTime: Date;
    if (accessTimeVal instanceof Date) {
      accessTime = accessTimeVal;
    } else if (typeof accessTimeVal === 'number') {
      // Excel 日期序列号
      accessTime = new Date((accessTimeVal - 25569) * 86400 * 1000);
    } else {
      accessTime = new Date(String(accessTimeVal ?? ''));
    }

    if (isNaN(accessTime.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析时间值 "${accessTimeVal}"`);
    }

    let doorId: string | undefined;
    if (doorIdIdx !== -1) {
      const did = String(row.getCell(doorIdIdx + 1).value ?? '').trim();
      if (did) doorId = did;
    }

    records.push({ patientId, accessTime, doorId });
  });

  return records;
}

/**
 * 解析门禁记录文件（自动识别 CSV/Excel）
 * @param filePath 文件路径
 * @returns 门禁记录数组
 */
export async function parseDoorRecords(filePath: string): Promise<DoorAccessRecord[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parseCSV(filePath);
  } else if (['.xlsx', '.xls'].includes(ext)) {
    return parseExcel(filePath);
  } else {
    throw new Error(`不支持的文件格式: ${ext}，仅支持 .csv 和 .xlsx/.xls`);
  }
}

export default parseDoorRecords;
