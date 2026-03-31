/**
 * 护理记录加载器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { parseNursingRecords } from '../src/loaders/nursing.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('护理记录加载器', () => {
  const testDataDir = path.join(__dirname, 'test-data-nursing');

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
    const csvFile = path.join(testDataDir, 'nursing-test.csv');

    afterEach(() => {
      if (fs.existsSync(csvFile)) {
        fs.unlinkSync(csvFile);
      }
    });

    test('应正确解析标准列名的 CSV', async () => {
      const csvContent = `patientId,recordTime,recordType
P001,2024-01-15 08:00:00,体温单
P001,2024-01-15 14:00:00,巡视记录
P002,2024-01-15 08:30:00,体温单
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(3);
      expect(records[0].patientId).toBe('P001');
      expect(records[0].recordType).toBe('体温单');
      expect(records[1].patientId).toBe('P001');
      expect(records[1].recordType).toBe('巡视记录');
      expect(records[2].patientId).toBe('P002');
    });

    test('应识别中文列名变体', async () => {
      const csvContent = `患者ID,记录时间,记录类型
P003,2024-01-16 09:00:00,体温单
P003,2024-01-16 21:00:00,巡视记录
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(2);
      expect(records[0].patientId).toBe('P003');
      expect(records[0].recordType).toBe('体温单');
    });

    test('应识别"住院号"作为患者ID列', async () => {
      const csvContent = `住院号,记录时间
P004,2024-01-17 08:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P004');
    });

    test('应识别"时间"作为记录时间列', async () => {
      const csvContent = `patientId,时间
P005,2024-01-18 10:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P005');
    });

    test('应处理可选的 recordType 列缺失', async () => {
      const csvContent = `patientId,recordTime
P006,2024-01-19 08:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P006');
      expect(records[0].recordType).toBeUndefined();
    });

    test('应跳过空行', async () => {
      const csvContent = `patientId,recordTime,recordType
P007,2024-01-20 08:00:00,体温单

P008,2024-01-20 09:00:00,巡视记录
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(2);
    });

    test('应正确解析不同日期时间格式', async () => {
      const csvContent = `patientId,recordTime
P009,2024-01-21T08:00:00
P010,2024/01/21 14:00:00
P011,2024.01.21 20:00:00
`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseNursingRecords(csvFile);

      expect(records).toHaveLength(3);
      expect(records[0].recordTime.getFullYear()).toBe(2024);
      expect(records[1].recordTime.getMonth()).toBe(0); // January
      expect(records[2].recordTime.getDate()).toBe(21);
    });
  });

  describe('Excel 解析', () => {
    const xlsxFile = path.join(testDataDir, 'nursing-test.xlsx');

    // 注意：不使用 afterEach 清理，因为在并行测试时会导致竞态条件
    // 文件会被顶层 afterAll 统一清理

    test('应正确解析标准列名的 Excel', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Nursing');

      worksheet.addRow(['patientId', 'recordTime', 'recordType']);
      worksheet.addRow(['P101', '2024-01-15 08:00:00', '体温单']);
      worksheet.addRow(['P101', '2024-01-15 14:00:00', '巡视记录']);
      worksheet.addRow(['P102', '2024-01-15 08:30:00', '体温单']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseNursingRecords(xlsxFile);

      expect(records).toHaveLength(3);
      expect(records[0].patientId).toBe('P101');
      expect(records[0].recordType).toBe('体温单');
      expect(records[1].patientId).toBe('P101');
      expect(records[2].patientId).toBe('P102');
    });

    test('应识别中文列名变体 in Excel', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Nursing');

      worksheet.addRow(['患者ID', '记录时间', '记录类型']);
      worksheet.addRow(['P103', '2024-01-16 09:00:00', '体温单']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseNursingRecords(xlsxFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P103');
    });

    test('应跳过空患者ID的行', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Nursing');

      worksheet.addRow(['patientId', 'recordTime', 'recordType']);
      worksheet.addRow(['P104', '2024-01-17 08:00:00', '体温单']);
      worksheet.addRow(['', '2024-01-17 09:00:00', '巡视记录']); // 空患者ID
      worksheet.addRow(['P105', '2024-01-17 10:00:00', '体温单']);

      await workbook.xlsx.writeFile(xlsxFile);

      const records = await parseNursingRecords(xlsxFile);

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
      fs.writeFileSync(csvFile, `recordTime\n2024-01-01 08:00:00`, 'utf-8');

      await expect(parseNursingRecords(csvFile)).rejects.toThrow(/无法识别的患者ID列/i);
    });

    test('CSV 缺少时间列应抛出错误', async () => {
      const csvFile = path.join(errorDir, 'no-time.csv');
      fs.writeFileSync(csvFile, `patientId\nP001`, 'utf-8');

      await expect(parseNursingRecords(csvFile)).rejects.toThrow(/无法识别的记录时间列/i);
    });

    test('不支持的文件格式应抛出错误', async () => {
      const txtFile = path.join(errorDir, 'test.txt');
      fs.writeFileSync(txtFile, 'some content', 'utf-8');

      await expect(parseNursingRecords(txtFile)).rejects.toThrow(/不支持的文件格式/i);
    });

    test('不存在的文件应抛出错误', async () => {
      await expect(parseNursingRecords('/non/existent/file.csv')).rejects.toThrow();
    });
  });
});
