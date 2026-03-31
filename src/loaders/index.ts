/**
 * 主数据加载器 orchestrator
 * 统一调用各子加载器，支持目录扫描自动识别文件类型
 */

import * as fs from 'fs';
import * as path from 'path';
import type { DataBundle, FileMapping } from '../types.js';
import { parseNursingRecords } from './nursing.js';
import { parseIVRecords } from './iv.js';
import { parseMealRecords } from './meal.js';
import { parseDoorRecords } from './door.js';
import { parseHospitalizationRecords } from './hospitalization.js';

// 目录扫描文件名模式
const FILE_PATTERNS = {
  hospitalization: ['hospitalization', '住院', 'inpatient', 'admission'],
  nursing: ['nursing', '护理', '体温', '巡视'],
  iv: ['iv', '输液', 'infusion', '注射'],
  meal: ['meal', '膳食', '订餐', '送餐', '餐饮'],
  door: ['door', '门禁', '刷卡', '通行', 'access'],
};

/**
 * 从文件名推断数据类型
 */
function inferFileType(fileName: string): keyof typeof FILE_PATTERNS | null {
  const lower = fileName.toLowerCase();
  for (const [type, patterns] of Object.entries(FILE_PATTERNS)) {
    for (const pattern of patterns) {
      if (lower.includes(pattern)) {
        return type as keyof typeof FILE_PATTERNS;
      }
    }
  }
  return null;
}

/**
 * 扫描目录，自动识别各数据文件
 */
export function scanDirectory(dataDir: string): FileMapping {
  if (!fs.existsSync(dataDir)) {
    throw new Error(`数据目录不存在: ${dataDir}`);
  }

  if (!fs.statSync(dataDir).isDirectory()) {
    throw new Error(`路径不是目录: ${dataDir}`);
  }

  const mapping: FileMapping = {};
  const files = fs.readdirSync(dataDir);

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (ext !== '.csv' && ext !== '.xlsx' && ext !== '.xls') {
      continue; // 跳过非数据文件
    }

    const fileType = inferFileType(file);
    if (fileType === null) {
      continue; // 无法识别的文件类型
    }

    const filePath = path.join(dataDir, file);

    // 避免重复：如果已有映射，不再覆盖
    if (mapping[fileType as keyof FileMapping] === undefined) {
      mapping[fileType as keyof FileMapping] = filePath;
    }
  }

  return mapping;
}

/**
 * 从文件映射加载所有数据
 */
export async function loadFromMapping(mapping: FileMapping): Promise<DataBundle> {
  const bundle: DataBundle = {
    hospitalization: [],
    nursing: [],
    iv: [],
    meal: [],
    door: [],
  };

  const loadPromises: Promise<void>[] = [];

  if (mapping.hospitalization) {
    loadPromises.push(
      parseHospitalizationRecords(mapping.hospitalization).then((records) => {
        bundle.hospitalization = records;
      })
    );
  }

  if (mapping.nursing) {
    loadPromises.push(
      parseNursingRecords(mapping.nursing).then((records) => {
        bundle.nursing = records;
      })
    );
  }

  if (mapping.iv) {
    loadPromises.push(
      parseIVRecords(mapping.iv).then((records) => {
        bundle.iv = records;
      })
    );
  }

  if (mapping.meal) {
    loadPromises.push(
      parseMealRecords(mapping.meal).then((records) => {
        bundle.meal = records;
      })
    );
  }

  if (mapping.door) {
    loadPromises.push(
      parseDoorRecords(mapping.door).then((records) => {
        bundle.door = records;
      })
    );
  }

  await Promise.all(loadPromises);
  return bundle;
}

/**
 * 主数据加载器
 */
export class DataLoader {
  private mapping: FileMapping;

  constructor(mapping?: FileMapping) {
    this.mapping = mapping ?? {};
  }

  /**
   * 从目录扫描自动识别文件并加载
   */
  async loadAll(dataDir: string): Promise<DataBundle> {
    this.mapping = scanDirectory(dataDir);
    return loadFromMapping(this.mapping);
  }

  /**
   * 获取当前文件映射
   */
  getMapping(): FileMapping {
    return { ...this.mapping };
  }

  /**
   * 获取已加载的数据统计
   */
  getStats(bundle: DataBundle): Record<string, number> {
    return {
      hospitalization: bundle.hospitalization.length,
      nursing: bundle.nursing.length,
      iv: bundle.iv.length,
      meal: bundle.meal.length,
      door: bundle.door.length,
      total: bundle.hospitalization.length + bundle.nursing.length + bundle.iv.length + bundle.meal.length + bundle.door.length,
    };
  }
}

export default DataLoader;
