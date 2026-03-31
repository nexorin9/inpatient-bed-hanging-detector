/**
 * 主数据加载器 orchestrator 单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { DataLoader, scanDirectory, loadFromMapping } from '../src/loaders/index.js';
import { parseNursingRecords } from '../src/loaders/nursing.js';
import { parseIVRecords } from '../src/loaders/iv.js';
import { parseMealRecords } from '../src/loaders/meal.js';
import { parseDoorRecords } from '../src/loaders/door.js';
import { parseHospitalizationRecords } from '../src/loaders/hospitalization.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('主数据加载器 orchestrator', () => {
  const testDataDir = path.join(__dirname, 'test-data', 'orchestrator');

  beforeAll(async () => {
    if (!fs.existsSync(testDataDir)) {
      fs.mkdirSync(testDataDir, { recursive: true });
    }
  });

  afterAll(async () => {
    if (fs.existsSync(testDataDir)) {
      fs.rmSync(testDataDir, { recursive: true });
    }
  });

  describe('scanDirectory', () => {
    test('应正确扫描并识别各类数据文件', async () => {
      // 创建测试文件
      const files = [
        { name: 'nursing.csv', content: 'patientId,recordTime\nP001,2024-01-15 08:00:00' },
        { name: 'iv.csv', content: 'patientId,executionTime\nP001,2024-01-15 09:00:00' },
        { name: 'meal.csv', content: 'patientId,mealTime\nP001,2024-01-15 12:00:00' },
        { name: 'door.csv', content: 'patientId,accessTime\nP001,2024-01-15 10:00:00' },
        { name: 'hospitalization.csv', content: 'patientId,admissionDate,dischargeDate\nP001,2024-01-01,2024-01-31' },
      ];

      for (const file of files) {
        fs.writeFileSync(path.join(testDataDir, file.name), file.content, 'utf-8');
      }

      const mapping = scanDirectory(testDataDir);

      expect(mapping.nursing).toBeDefined();
      expect(mapping.iv).toBeDefined();
      expect(mapping.meal).toBeDefined();
      expect(mapping.door).toBeDefined();
      expect(mapping.hospitalization).toBeDefined();

      // 清理
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file.name));
      }
    });

    test('应识别中文文件名', async () => {
      const files = [
        { name: '护理记录.csv', content: 'patientId,recordTime\nP001,2024-01-15 08:00:00' },
        { name: '输液记录.csv', content: 'patientId,executionTime\nP001,2024-01-15 09:00:00' },
        { name: '住院记录.csv', content: 'patientId,admissionDate,dischargeDate\nP001,2024-01-01,2024-01-31' },
      ];

      for (const file of files) {
        fs.writeFileSync(path.join(testDataDir, file.name), file.content, 'utf-8');
      }

      const mapping = scanDirectory(testDataDir);

      expect(mapping.nursing).toBeDefined();
      expect(mapping.iv).toBeDefined();
      expect(mapping.hospitalization).toBeDefined();

      // 清理
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file.name));
      }
    });

    test('应识别 Excel 文件', async () => {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Nursing');
      worksheet.addRow(['patientId', 'recordTime']);
      worksheet.addRow(['P001', '2024-01-15 08:00:00']);

      const xlsxPath = path.join(testDataDir, 'nursing.xlsx');
      await workbook.xlsx.writeFile(xlsxPath);

      const mapping = scanDirectory(testDataDir);

      expect(mapping.nursing).toBeDefined();
      expect(mapping.nursing).toContain('.xlsx');

      fs.unlinkSync(xlsxPath);
    });

    test('应跳过无法识别的文件', async () => {
      const unrelatedFile = path.join(testDataDir, 'readme.txt');
      fs.writeFileSync(unrelatedFile, 'some text content', 'utf-8');

      const mapping = scanDirectory(testDataDir);

      expect(Object.keys(mapping).length).toBe(0);

      fs.unlinkSync(unrelatedFile);
    });

    test('不存在目录应抛出错误', () => {
      expect(() => scanDirectory('/non/existent/directory')).toThrow(/数据目录不存在/i);
    });

    test('非目录路径应抛出错误', () => {
      const filePath = path.join(testDataDir, 'test.txt');
      fs.writeFileSync(filePath, 'content', 'utf-8');
      try {
        expect(() => scanDirectory(filePath)).toThrow(/路径不是目录/i);
      } finally {
        fs.unlinkSync(filePath);
      }
    });
  });

  describe('DataLoader', () => {
    test('loadAll 应正确加载所有数据', async () => {
      // 创建测试文件
      const files = [
        { name: 'nursing.csv', content: 'patientId,recordTime\nP001,2024-01-15 08:00:00\nP002,2024-01-15 09:00:00' },
        { name: 'iv.csv', content: 'patientId,executionTime\nP001,2024-01-15 09:00:00' },
        { name: 'meal.csv', content: 'patientId,mealTime\nP001,2024-01-15 12:00:00' },
        { name: 'door.csv', content: 'patientId,accessTime\nP001,2024-01-15 10:00:00' },
        { name: 'hospitalization.csv', content: 'patientId,admissionDate,dischargeDate\nP001,2024-01-01,2024-01-31\nP002,2024-01-10,2024-01-20' },
      ];

      for (const file of files) {
        fs.writeFileSync(path.join(testDataDir, file.name), file.content, 'utf-8');
      }

      const loader = new DataLoader();
      const bundle = await loader.loadAll(testDataDir);

      expect(bundle.nursing).toHaveLength(2);
      expect(bundle.iv).toHaveLength(1);
      expect(bundle.meal).toHaveLength(1);
      expect(bundle.door).toHaveLength(1);
      expect(bundle.hospitalization).toHaveLength(2);

      const stats = loader.getStats(bundle);
      expect(stats.total).toBe(7); // nursing(2) + iv(1) + meal(1) + door(1) + hospitalization(2) = 7

      // 清理
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file.name));
      }
    });

    test('loadFromMapping 应正确加载指定文件', async () => {
      const files = [
        { name: 'nursing-test.csv', content: 'patientId,recordTime\nP001,2024-01-15 08:00:00' },
        { name: 'iv-test.csv', content: 'patientId,executionTime\nP001,2024-01-15 09:00:00' },
      ];

      for (const file of files) {
        fs.writeFileSync(path.join(testDataDir, file.name), file.content, 'utf-8');
      }

      const mapping = {
        nursing: path.join(testDataDir, 'nursing-test.csv'),
        iv: path.join(testDataDir, 'iv-test.csv'),
      };

      const bundle = await loadFromMapping(mapping);

      expect(bundle.nursing).toHaveLength(1);
      expect(bundle.iv).toHaveLength(1);
      expect(bundle.hospitalization).toHaveLength(0); // 未指定

      // 清理
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file.name));
      }
    });

    test('getMapping 应返回当前映射副本', async () => {
      const loader = new DataLoader({ nursing: '/path/to/nursing.csv' });
      const mapping = loader.getMapping();

      expect(mapping.nursing).toBe('/path/to/nursing.csv');

      // 修改返回值不应影响内部状态
      mapping.nursing = '/changed/path';
      const mapping2 = loader.getMapping();
      expect(mapping2.nursing).toBe('/path/to/nursing.csv');
    });

    test('getStats 应返回正确统计', async () => {
      const loader = new DataLoader();
      const bundle = {
        hospitalization: [{ patientId: 'P001' } as any],
        nursing: [{ patientId: 'P001' } as any, { patientId: 'P002' } as any],
        iv: [],
        meal: [{ patientId: 'P001' } as any],
        door: [],
      };

      const stats = loader.getStats(bundle);

      expect(stats.hospitalization).toBe(1);
      expect(stats.nursing).toBe(2);
      expect(stats.iv).toBe(0);
      expect(stats.meal).toBe(1);
      expect(stats.door).toBe(0);
      expect(stats.total).toBe(4);
    });

    test('空目录应返回空数据', async () => {
      const emptyDir = path.join(testDataDir, 'empty');
      if (!fs.existsSync(emptyDir)) {
        fs.mkdirSync(emptyDir, { recursive: true });
      }

      const loader = new DataLoader();
      const bundle = await loader.loadAll(emptyDir);

      expect(bundle.hospitalization).toHaveLength(0);
      expect(bundle.nursing).toHaveLength(0);
      expect(bundle.iv).toHaveLength(0);
      expect(bundle.meal).toHaveLength(0);
      expect(bundle.door).toHaveLength(0);
    });

    test('部分数据文件缺失时应正常加载', async () => {
      // 只创建部分文件
      const files = [
        { name: 'nursing.csv', content: 'patientId,recordTime\nP001,2024-01-15 08:00:00' },
        // 故意不创建 iv.csv, meal.csv, door.csv, hospitalization.csv
      ];

      for (const file of files) {
        fs.writeFileSync(path.join(testDataDir, file.name), file.content, 'utf-8');
      }

      const loader = new DataLoader();
      const bundle = await loader.loadAll(testDataDir);

      expect(bundle.nursing).toHaveLength(1);
      expect(bundle.iv).toHaveLength(0);
      expect(bundle.meal).toHaveLength(0);
      expect(bundle.door).toHaveLength(0);
      expect(bundle.hospitalization).toHaveLength(0);

      // 清理
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file.name));
      }
    });
  });
});
