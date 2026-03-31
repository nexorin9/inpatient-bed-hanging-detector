/**
 * 住院记录数据加载器
 * 支持 CSV/Excel 格式，自动识别列名变体
 */

import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as path from 'path';
import type { HospitalizationStay } from '../types.js';

// 列名变体映射
const PATIENT_ID_COLUMNS = ['patientId', '患者ID', '住院号', 'patient_id', 'PatientID', 'PatientId', '病历号', '住院号'];
const ADMISSION_DATE_COLUMNS = ['admissionDate', '入院日期', '入院时间', 'admission_date', 'AdmissionDate', 'Admission_Date', '入院时刻', '入住日期'];
const DISCHARGE_DATE_COLUMNS = ['dischargeDate', '出院日期', '出院时间', 'discharge_date', 'DischargeDate', 'Discharge_Date', '出院时刻', '离院日期'];
const DEPARTMENT_COLUMNS = ['department', '科室', '病区', 'department_name', 'Department', '所属科室', '病区名称'];
const AVG_DAILY_COST_COLUMNS = ['avgDailyCost', '日均费用', '日均消费', 'avg_daily_cost', 'AvgDailyCost', 'AverageDailyCost', '日费用', '床日费'];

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
 * 从原始行数据中提取入院日期
 */
function extractAdmissionDate(row: Record<string, unknown>): Date {
  for (const col of ADMISSION_DATE_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的入院日期列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取出院日期
 */
function extractDischargeDate(row: Record<string, unknown>): Date {
  for (const col of DISCHARGE_DATE_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const parsed = new Date(String(val).trim());
      if (!isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }
  throw new Error(`无法识别的出院日期列: ${JSON.stringify(row)}`);
}

/**
 * 从原始行数据中提取科室
 */
function extractDepartment(row: Record<string, unknown>): string | undefined {
  for (const col of DEPARTMENT_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return undefined;
}

/**
 * 从原始行数据中提取日均费用
 */
function extractAvgDailyCost(row: Record<string, unknown>): number | undefined {
  for (const col of AVG_DAILY_COST_COLUMNS) {
    const val = row[col];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      const num = parseFloat(String(val).trim());
      if (!isNaN(num)) {
        return num;
      }
    }
  }
  return undefined;
}

/**
 * 解析 CSV 格式住院记录
 */
async function parseCSV(filePath: string): Promise<HospitalizationStay[]> {
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const records: HospitalizationStay[] = results.data.map((row) => ({
            patientId: extractPatientId(row),
            admissionDate: extractAdmissionDate(row),
            dischargeDate: extractDischargeDate(row),
            department: extractDepartment(row),
            avgDailyCost: extractAvgDailyCost(row),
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
 * 解析 Excel 格式住院记录
 */
async function parseExcel(filePath: string): Promise<HospitalizationStay[]> {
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
  const admissionDateIdx = headers.findIndex((h) => ADMISSION_DATE_COLUMNS.includes(h));
  const dischargeDateIdx = headers.findIndex((h) => DISCHARGE_DATE_COLUMNS.includes(h));
  const departmentIdx = headers.findIndex((h) => DEPARTMENT_COLUMNS.includes(h));
  const avgDailyCostIdx = headers.findIndex((h) => AVG_DAILY_COST_COLUMNS.includes(h));

  if (patientIdIdx === -1) {
    throw new Error(`未找到患者ID列，可选列名: ${PATIENT_ID_COLUMNS.join(', ')}`);
  }
  if (admissionDateIdx === -1) {
    throw new Error(`未找到入院日期列，可选列名: ${ADMISSION_DATE_COLUMNS.join(', ')}`);
  }
  if (dischargeDateIdx === -1) {
    throw new Error(`未找到出院日期列，可选列名: ${DISCHARGE_DATE_COLUMNS.join(', ')}`);
  }

  const records: HospitalizationStay[] = [];

  worksheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return; // 跳过表头

    const patientId = String(row.getCell(patientIdIdx + 1).value ?? '').trim();
    if (!patientId) return;

    // 解析入院日期
    const admissionVal = row.getCell(admissionDateIdx + 1).value;
    let admissionDate: Date;
    if (admissionVal instanceof Date) {
      admissionDate = admissionVal;
    } else if (typeof admissionVal === 'number') {
      admissionDate = new Date((admissionVal - 25569) * 86400 * 1000);
    } else {
      admissionDate = new Date(String(admissionVal ?? ''));
    }

    if (isNaN(admissionDate.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析入院日期 "${admissionVal}"`);
    }

    // 解析出院日期
    const dischargeVal = row.getCell(dischargeDateIdx + 1).value;
    let dischargeDate: Date;
    if (dischargeVal instanceof Date) {
      dischargeDate = dischargeVal;
    } else if (typeof dischargeVal === 'number') {
      dischargeDate = new Date((dischargeVal - 25569) * 86400 * 1000);
    } else {
      dischargeDate = new Date(String(dischargeVal ?? ''));
    }

    if (isNaN(dischargeDate.getTime())) {
      throw new Error(`行 ${rowNum}: 无法解析出院日期 "${dischargeVal}"`);
    }

    // 解析科室（可选）
    let department: string | undefined;
    if (departmentIdx !== -1) {
      const dept = String(row.getCell(departmentIdx + 1).value ?? '').trim();
      if (dept) department = dept;
    }

    // 解析日均费用（可选）
    let avgDailyCost: number | undefined;
    if (avgDailyCostIdx !== -1) {
      const cost = row.getCell(avgDailyCostIdx + 1).value;
      if (cost !== null && cost !== undefined) {
        const num = typeof cost === 'number' ? cost : parseFloat(String(cost).trim());
        if (!isNaN(num)) avgDailyCost = num;
      }
    }

    records.push({ patientId, admissionDate, dischargeDate, department, avgDailyCost });
  });

  return records;
}

/**
 * 解析住院记录文件（自动识别 CSV/Excel）
 * @param filePath 文件路径
 * @returns 住院记录数组
 */
export async function parseHospitalizationRecords(filePath: string): Promise<HospitalizationStay[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parseCSV(filePath);
  } else if (['.xlsx', '.xls'].includes(ext)) {
    return parseExcel(filePath);
  } else {
    throw new Error(`不支持的文件格式: ${ext}，仅支持 .csv 和 .xlsx/.xls`);
  }
}

export default parseHospitalizationRecords;
