/**
 * 膳食记录数据加载器
 * 支持 CSV/Excel 格式，自动识别列名变体
 */

import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import type { MealRecord } from '../types.js';

// 列名变体映射
const PATIENT_ID_COLUMNS = ['patientId', '患者ID', '住院号', 'patient_id', 'PatientID', 'PatientId', '病历号', '住院号'];
const MEAL_TIME_COLUMNS = ['mealTime', '订餐时间', '送餐时间', 'meal_time', 'MealTime', 'Meal_Time', '用餐时间', '就餐时间', '开餐时间'];
const MEAL_TYPE_COLUMNS = ['mealType', '餐种', '餐型', 'meal_type', 'MealType', 'Meal_Type', '餐别', '用餐类型'];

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
 * 从原始行数据中提取膳食时间
 */
function extractMealTime(row: Record<string, unknown>): Date {
  for (const col of MEAL_TIME_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的膳食时间列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取餐种类型
 */
function extractMealType(row: Record<string, unknown>): string | undefined {
  for (const col of MEAL_TYPE_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return undefined;
}

/**
 * 解析 CSV 格式膳食记录
 */
async function parseCSV(filePath: string): Promise<MealRecord[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const records: MealRecord[] = results.data.map((row) => ({
            patientId: extractPatientId(row),
            mealTime: extractMealTime(row),
            mealType: extractMealType(row),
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
 * 解析 Excel 格式膳食记录
 */
async function parseExcel(filePath: string): Promise<MealRecord[]> {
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
  const mealTimeIdx = headers.findIndex((h) => MEAL_TIME_COLUMNS.includes(h));
  const mealTypeIdx = headers.findIndex((h) => MEAL_TYPE_COLUMNS.includes(h));

  if (patientIdIdx === -1) {
    throw new Error(`未找到患者ID列，可选列名: ${PATIENT_ID_COLUMNS.join(', ')}`);
  }
  if (mealTimeIdx === -1) {
    throw new Error(`未找到膳食时间列，可选列名: ${MEAL_TIME_COLUMNS.join(', ')}`);
  }

  const records: MealRecord[] = [];

  worksheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return; // 跳过表头

    const patientId = String(row.getCell(patientIdIdx + 1).value ?? '').trim();
    if (!patientId) return;

    const mealTimeVal = row.getCell(mealTimeIdx + 1).value;
    let mealTime: Date;
    if (mealTimeVal instanceof Date) {
      mealTime = mealTimeVal;
    } else if (typeof mealTimeVal === 'number') {
      // Excel 日期序列号
      mealTime = new Date((mealTimeVal - 25569) * 86400 * 1000);
    } else {
      mealTime = new Date(String(mealTimeVal ?? ''));
    }

    if (isNaN(mealTime.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析时间值 "${mealTimeVal}"`);
    }

    let mealType: string | undefined;
    if (mealTypeIdx !== -1) {
      const mt = String(row.getCell(mealTypeIdx + 1).value ?? '').trim();
      if (mt) mealType = mt;
    }

    records.push({ patientId, mealTime, mealType });
  });

  return records;
}

/**
 * 解析膳食记录文件（自动识别 CSV/Excel）
 * @param filePath 文件路径
 * @returns 膳食记录数组
 */
export async function parseMealRecords(filePath: string): Promise<MealRecord[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parseCSV(filePath);
  } else if (['.xlsx', '.xls'].includes(ext)) {
    return parseExcel(filePath);
  } else {
    throw new Error(`不支持的文件格式: ${ext}，仅支持 .csv 和 .xlsx/.xls`);
  }
}

export default parseMealRecords;
