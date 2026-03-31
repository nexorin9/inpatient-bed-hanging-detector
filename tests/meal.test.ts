/**
 * 膳食记录加载器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { parseMealRecords } from '../src/loaders/meal.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('膳食记录加载器', () => {
  const testDataDir = path.join(__dirname, 'test-data-meal');

  beforeAll(async () => {
    // 确保测试数据目录存在（每次都创建，防止被其他测试删除）
    fs.mkdirSync(testDataDir, { recursive: true });
  });

  afterAll(async () => {
    // 清理测试数据目录（使用 recursive 删除更可靠）
    try {
      if (fs.existsSync(testDataDir)) {
        fs.rmSync(testDataDir, { recursive: true, force: true });
      }
    } catch (e: any) {
      // 忽略清理错误（Jest 并行测试可能导致临时文件冲突）
    }
  });

  describe('CSV 解析', () => {
    const csvFile = path.join(testDataDir, 'meal-test.csv');

    afterEach(() => {
      if (fs.existsSync(csvFile)) {
        fs.unlinkSync(csvFile);
      }
    });

    test('应正确解析标准列名的 CSV', async () => {
      const csvContent = `patientId,mealTime,mealType
P001,2024-01-15 08:00:00,早餐
P001,2024-01-15 12:00:00,午餐
P002,2024-01-15 18:00:00,晚餐
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(3);
      expect(records[0].patientId).toBe('P001');
      expect(records[0].mealType).toBe('早餐');
      expect(records[1].patientId).toBe('P001');
      expect(records[1].mealType).toBe('午餐');
      expect(records[2].patientId).toBe('P002');
      expect(records[2].mealType).toBe('晚餐');
    });

    test('应识别中文列名变体', async () => {
      const csvContent = `患者ID,订餐时间,餐种
P003,2024-01-16 08:00:00,早餐
P003,2024-01-16 12:00:00,午餐
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(2);
      expect(records[0].patientId).toBe('P003');
      expect(records[0].mealType).toBe('早餐');
    });

    test('应识别"住院号"作为患者ID列', async () => {
      const csvContent = `住院号,送餐时间
P004,2024-01-17 08:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P004');
    });

    test('应识别"用餐时间"作为膳食时间列', async () => {
      const csvContent = `patientId,用餐时间
P005,2024-01-18 12:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P005');
    });

    test('应识别"餐别"作为餐种类型列', async () => {
      const csvContent = `patientId,mealTime,餐别
P006,2024-01-19 08:00:00,早餐
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P006');
      expect(records[0].mealType).toBe('早餐');
    });

    test('应处理可选的 mealType 列缺失', async () => {
      const csvContent = `patientId,mealTime
P006,2024-01-19 08:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P006');
      expect(records[0].mealType).toBeUndefined();
    });

    test('应跳过空行', async () => {
      const csvContent = `patientId,mealTime,mealType
P007,2024-01-20 08:00:00,早餐

P008,2024-01-20 12:00:00,午餐
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(2);
    });

    test('应正确解析不同日期时间格式', async () => {
      const csvContent = `patientId,mealTime
P009,2024-01-21T08:00:00
P010,2024/01/21 12:00:00
P011,2024.01.21 18:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseMealRecords(csvFile);

      expect(records).toHaveLength(3);
      expect(records[0].mealTime.getFullYear()).toBe(2024);
      expect(records[1].mealTime.getMonth()).toBe(0); // January
      expect(records[2].mealTime.getDate()).toBe(21);
    });
  });

  describe('Excel 解析', () => {
    const xlsxFile = path.join(testDataDir, 'meal-test.xlsx');

    afterEach(() => {
      if (fs.existsSync(xlsxFile)) {
        fs.unlinkSync(xlsxFile);
      }
    });

    test('应正确解析标准列名的 Excel', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Meal');

      worksheet.addRow(['patientId', 'mealTime', 'mealType']);
      worksheet.addRow(['P101', '2024-01-15 08:00:00', '早餐']);
      worksheet.addRow(['P101', '2024-01-15 12:00:00', '午餐']);
      worksheet.addRow(['P102', '2024-01-15 18:00:00', '晚餐']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseMealRecords(xlsxFile);

      expect(records).toHaveLength(3);
      expect(records[0].patientId).toBe('P101');
      expect(records[0].mealType).toBe('早餐');
      expect(records[1].patientId).toBe('P101');
      expect(records[2].patientId).toBe('P102');
    });

    test('应识别中文列名变体 in Excel', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Meal');

      worksheet.addRow(['患者ID', '订餐时间', '餐种']);
      worksheet.addRow(['P103', '2024-01-16 08:00:00', '早餐']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseMealRecords(xlsxFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P103');
      expect(records[0].mealType).toBe('早餐');
    });

    test('应跳过空患者ID的行', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Meal');

      worksheet.addRow(['patientId', 'mealTime', 'mealType']);
      worksheet.addRow(['P104', '2024-01-17 08:00:00', '早餐']);
      worksheet.addRow(['', '2024-01-17 12:00:00', '午餐']); // 空患者ID
      worksheet.addRow(['P105', '2024-01-17 18:00:00', '晚餐']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseMealRecords(xlsxFile);

      expect(records).toHaveLength(2);
    });
  });

  describe('错误处理', () => {
    const errorDir = path.join(testDataDir, 'error-test');

    beforeAll(() => {
      if (!fs.existsSync(errorDir)) {
        fs.mkdirSync(errorDir, { recursive: true });
      }
    });

    afterAll(() => {
      if (fs.existsSync(errorDir)) {
        fs.rmdirSync(errorDir, { recursive: true });
      }
    });

    test('CSV 缺少患者ID列应抛出错误', async () => {
      const csvFile = path.join(errorDir, 'no-patient-id.csv');
      fs.writeFileSync(csvFile, `mealTime\n2024-01-01 08:00:00`, 'utf-8');

      await expect(parseMealRecords(csvFile)).rejects.toThrow(/无法识别的患者ID列/i);
    });

    test('CSV 缺少时间列应抛出错误', async () => {
      const csvFile = path.join(errorDir, 'no-time.csv');
      fs.writeFileSync(csvFile, `patientId\nP001`, 'utf-8');

      await expect(parseMealRecords(csvFile)).rejects.toThrow(/无法识别的膳食时间列/i);
    });

    test('不支持的文件格式应抛出错误', async () => {
      const txtFile = path.join(errorDir, 'test.txt');
      fs.writeFileSync(txtFile, 'some content', 'utf-8');

      await expect(parseMealRecords(txtFile)).rejects.toThrow(/不支持的文件格式/i);
    });

    test('不存在的文件应抛出错误', async () => {
      await expect(parseMealRecords('/non/existent/file.csv')).rejects.toThrow();
    });
  });
});
