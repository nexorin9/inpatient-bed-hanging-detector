/**
 * 住院记录数据加载器测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { parseHospitalizationRecords } from '../src/loaders/hospitalization.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('住院记录数据加载器', () => {
  const testDataDir = path.join(__dirname, '..', 'data');

  beforeAll(() => {
    if (!fs.existsSync(testDataDir)) {
      fs.mkdirSync(testDataDir, { recursive: true });
    }
  });

  describe('CSV 解析', () => {
    const csvFile = path.join(testDataDir, 'hospitalization-test.csv');

    beforeAll(() => {
      const csvContent = `patientId,admissionDate,dischargeDate,department,avgDailyCost
P001,2024-01-01 08:00:00,2024-01-10 12:00:00,心内科,580.5
P002,2024-01-05 09:30:00,2024-01-15 16:00:00,呼吸科,650
P003,2024-01-10 10:00:00,2024-01-20 14:00:00,消化科,520.25`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');
    });

    afterAll(() => {
      if (fs.existsSync(csvFile)) {
        fs.unlinkSync(csvFile);
      }
    });

    it('应正确解析标准列名的 CSV 文件', async () => {
      const records = await parseHospitalizationRecords(csvFile);

      expect(records).toHaveLength(3);

      expect(records[0].patientId).toBe('P001');
      expect(records[0].department).toBe('心内科');
      expect(records[0].avgDailyCost).toBe(580.5);
      expect(records[0].admissionDate).toBeInstanceOf(Date);
      expect(records[0].dischargeDate).toBeInstanceOf(Date);

      expect(records[1].patientId).toBe('P002');
      expect(records[1].department).toBe('呼吸科');
      expect(records[1].avgDailyCost).toBe(650);

      expect(records[2].patientId).toBe('P003');
      expect(records[2].department).toBe('消化科');
    });

    it('出院日期应晚于入院日期', async () => {
      const records = await parseHospitalizationRecords(csvFile);

      for (const record of records) {
        expect(record.dischargeDate.getTime()).toBeGreaterThan(record.admissionDate.getTime());
      }
    });
  });

  describe('列名变体识别', () => {
    const csvFile = path.join(testDataDir, 'hospitalization-variant-test.csv');

    afterAll(() => {
      if (fs.existsSync(csvFile)) {
        fs.unlinkSync(csvFile);
      }
    });

    it('应识别中文列名', async () => {
      const csvContent = `患者ID,入院日期,出院日期,科室,日均费用
P101,2024-02-01,2024-02-10,神经内科,700
P102,2024-02-05,2024-02-15,内分泌科,550`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseHospitalizationRecords(csvFile);

      expect(records).toHaveLength(2);
      expect(records[0].patientId).toBe('P101');
      expect(records[0].department).toBe('神经内科');
    });

    it('应识别"住院号"作为患者ID', async () => {
      const csvContent = `住院号,入院时间,出院时间
P201,2024-03-01 08:00,2024-03-10 12:00`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      const records = await parseHospitalizationRecords(csvFile);

      expect(records).toHaveLength(1);
      expect(records[0].patientId).toBe('P201');
    });
  });

  describe('错误处理', () => {
    const csvFile = path.join(testDataDir, 'hospitalization-error-test.csv');

    afterEach(() => {
      if (fs.existsSync(csvFile)) {
        fs.unlinkSync(csvFile);
      }
    });

    it('缺少患者ID列时应抛出错误', async () => {
      const csvContent = `admissionDate,dischargeDate
2024-01-01,2024-01-10`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      await expect(parseHospitalizationRecords(csvFile)).rejects.toThrow('无法识别的患者ID列');
    });

    it('缺少入院日期列时应抛出错误', async () => {
      const csvContent = `patientId,dischargeDate
P001,2024-01-10`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      await expect(parseHospitalizationRecords(csvFile)).rejects.toThrow('无法识别的入院日期列');
    });

    it('缺少出院日期列时应抛出错误', async () => {
      const csvContent = `patientId,admissionDate
P001,2024-01-01`;
      fs.writeFileSync(csvFile, csvContent, 'utf-8');

      await expect(parseHospitalizationRecords(csvFile)).rejects.toThrow('无法识别的出院日期列');
    });

    it('不支持的文件格式应抛出错误', async () => {
      const txtFile = path.join(testDataDir, 'hospitalization-test.txt');
      fs.writeFileSync(txtFile, 'dummy content', 'utf-8');

      await expect(parseHospitalizationRecords(txtFile)).rejects.toThrow('不支持的文件格式');

      fs.unlinkSync(txtFile);
    });
  });

  describe('Excel 解析', () => {
    const excelFile = path.join(testDataDir, 'hospitalization-test.xlsx');

    it('应能解析 Excel 文件（如已创建）', async () => {
      if (!fs.existsSync(excelFile)) {
        // Excel 解析测试需要预先创建的 Excel 文件，这里跳过
        return;
      }

      const records = await parseHospitalizationRecords(excelFile);
      expect(records.length).toBeGreaterThan(0);
    });
  });
});
