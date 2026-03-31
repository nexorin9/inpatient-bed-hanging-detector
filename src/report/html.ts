/**
 * 住院挂床检测器 - HTML 报告生成器
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { SuspicionCase, ReportSummary } from '../types.js';

// 获取当前文件所在目录（ES 模块兼容）
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 读取 Handlebars 模板
function loadTemplate(): string {
  // 从 dist/report/ 回溯到项目根目录，再进入 src/report/templates/
  const templatePath = path.resolve(__dirname, '../../src/report/templates', 'suspicion-report.hbs');
  return fs.readFileSync(templatePath, 'utf-8');
}

// 简单的 Handlebars 模板引擎实现
interface TemplateContext {
  cases?: SuspicionCase[];
  summary?: ReportSummary;
  generateTime?: string;
  [key: string]: unknown;
}

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function compileTemplate(template: string): (context: TemplateContext) => string {
  return function(context: TemplateContext): string {
    // 处理条件块 {{#if}}...{{/if}}
    let result = template.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{else\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key, ifBlock, elseBlock) => {
      const value = context[key];
      if (value && (Array.isArray(value) ? value.length > 0 : true)) {
        return ifBlock;
      }
      return elseBlock || '';
    });

    // 处理简单的 {{#if}}...{{/if}} (without else)
    result = result.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key, block) => {
      const value = context[key];
      if (value && (Array.isArray(value) ? value.length > 0 : true)) {
        return block;
      }
      return '';
    });

    // 处理 {{#each}}...{{/each}}
    result = result.replace(/\{\{#each\s+(\w+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, key, itemTemplate) => {
      const array = context[key];
      if (!Array.isArray(array)) return '';
      return array.map((item, index) => {
        let itemStr = itemTemplate;
        // 替换 {{.}} 为当前项
        itemStr = itemStr.replace(/\{\{\.\}\}/g, String(item));
        // 替换 {{@index}} 为索引
        itemStr = itemStr.replace(/\{\{@index\}\}/g, String(index));
        return itemStr;
      }).join('');
    });

    // 处理 {{{json}}} 助手 - 输出原始 JSON
    result = result.replace(/\{\{\{json\s+(\w+)\}\}\}/g, (_, key) => {
      const value = context[key];
      return JSON.stringify(value || []);
    });

    // 处理 {{formatNumber}} 助手
    result = result.replace(/\{\{formatNumber\s+(\w+)\}\}/g, (_, key) => {
      const value = context[key];
      if (typeof value === 'number') {
        return value.toLocaleString('zh-CN');
      }
      return String(value || '');
    });

    // 处理普通变量 {{key}}
    result = result.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (_, key) => {
      const keys = key.split('.');
      let value: unknown = context;
      for (const k of keys) {
        if (value && typeof value === 'object' && k in value) {
          value = (value as Record<string, unknown>)[k];
        } else {
          return '';
        }
      }
      if (value instanceof Date) {
        return value.toLocaleDateString('zh-CN');
      }
      if (typeof value === 'object' && value !== null) {
        return escapeHtml(JSON.stringify(value));
      }
      return escapeHtml(value);
    });

    // 处理注释 {{! }}
    result = result.replace(/\{\{![\s\S]*?\}\}/g, '');

    return result;
  };
}

/**
 * 生成 HTML 报告
 * @param cases 挂床嫌疑个案列表
 * @param summary 报告摘要
 * @param outputPath 输出文件路径
 */
export function generateHTMLReport(cases: SuspicionCase[], summary: ReportSummary, outputPath: string): void {
  // 加载并编译模板
  const templateContent = loadTemplate();
  const compiled = compileTemplate(templateContent);

  // 准备上下文数据
  const context: TemplateContext = {
    cases,
    summary,
    generateTime: new Date().toLocaleString('zh-CN')
  };

  // 渲染模板
  const html = compiled(context);

  // 确保输出目录存在
  const outputDir = path.dirname(outputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 写入文件
  fs.writeFileSync(outputPath, html, 'utf-8');
}

export default generateHTMLReport;
