/**
 * 住院挂床检测器 - CLI 主程序
 * 支持 detect、summary、export 命令
 */

import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs';
import { DataLoader } from './loaders/index.js';
import { EvidenceEngine } from './engine/evidence.js';
import { GhostBedDetector, DEFAULT_CONFIG } from './engine/detector.js';
import { generateSummary } from './engine/stats.js';
import type { SuspicionCase, ReportSummary, CLIConfig } from './types.js';

// 版本信息
const VERSION = '1.0.0';

/**
 * 确保目录存在
 */
function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * 加载数据并进行检测
 */
async function runDetection(config: CLIConfig): Promise<{ cases: SuspicionCase[]; summary: ReportSummary }> {
  console.log('🔍 住院挂床检测器');
  console.log('==================\n');

  // 1. 加载数据
  console.log('📂 正在加载数据...');
  const loader = new DataLoader();
  const data = await loader.loadAll(config.dataDir);

  const stats = loader.getStats(data);
  console.log(`   住院记录: ${stats.hospitalization} 条`);
  console.log(`   护理记录: ${stats.nursing} 条`);
  console.log(`   输液记录: ${stats.iv} 条`);
  console.log(`   膳食记录: ${stats.meal} 条`);
  console.log(`   门禁记录: ${stats.door} 条`);
  console.log('');

  if (stats.hospitalization === 0) {
    throw new Error('未找到住院记录数据，请检查数据目录');
  }

  // 2. 提取引擎
  console.log('🔎 正在提取引擎...');
  const evidenceEngine = new EvidenceEngine();
  const evidenceMap = evidenceEngine.extractEvidence(data);
  console.log(`   发现 ${evidenceMap.size} 名患者有证据记录`);
  console.log('');

  // 3. 检测挂床
  console.log('⚠️  正在检测挂床嫌疑...');
  const detector = new GhostBedDetector({
    confidenceThresholdHigh: config.threshold,
    consecutiveHoursAbsent: DEFAULT_CONFIG.consecutiveHoursAbsent,
    minEvidencePoints: DEFAULT_CONFIG.minEvidencePoints,
  });

  const cases = detector.detectSuspicionCases(data.hospitalization, evidenceMap);
  console.log(`   检测完成，发现 ${cases.length} 个挂床嫌疑个案`);
  console.log('');

  // 4. 生成统计摘要
  const summary = generateSummary(cases);

  // 5. 输出摘要信息
  console.log('📊 检测结果摘要');
  console.log('---------------');
  console.log(`   总患者数: ${summary.totalPatients}`);
  console.log(`   高风险: ${summary.highRisk} 人`);
  console.log(`   中风险: ${summary.mediumRisk} 人`);
  console.log(`   低风险: ${summary.lowRisk} 人`);

  if (summary.departmentDistribution.length > 0) {
    console.log('\n   科室分布 (嫌疑比例):');
    for (const dept of summary.departmentDistribution.slice(0, 5)) {
      console.log(`     ${dept.department}: ${dept.percentage}% (${dept.suspicionCases}/${dept.totalPatients})`);
    }
  }

  if (summary.financialImpact) {
    console.log('\n   财务影响估算:');
    console.log(`     虚报天数: ${summary.financialImpact.estimatedDays} 天`);
    console.log(`     虚报费用: ¥${summary.financialImpact.estimatedCost.toLocaleString()}`);
  }

  console.log('');

  return { cases, summary };
}

/**
 * 检测命令
 */
async function detectAction(config: CLIConfig): Promise<void> {
  try {
    const { cases, summary } = await runDetection(config);

    // 确保输出目录存在
    ensureDir(config.outputDir);

    // 根据格式输出报告
    if (config.format === 'html') {
      // 动态导入 HTML 报告生成器
      const { generateHTMLReport } = await import('./report/html.js');
      const outputPath = path.join(config.outputDir, 'suspicion-report.html');
      generateHTMLReport(cases, summary, outputPath);
      console.log(`✅ HTML 报告已生成: ${outputPath}`);
    } else {
      // JSON 格式
      const { exportToJSON } = await import('./report/json.js');
      const outputPath = path.join(config.outputDir, 'suspicion-report.json');
      exportToJSON(cases, summary, outputPath);
      console.log(`✅ JSON 报告已生成: ${outputPath}`);
    }

    // 同时生成一份 JSON 摘要供 summary 命令使用
    const summaryPath = path.join(config.outputDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
    console.log(`📄 摘要已保存: ${summaryPath}`);

  } catch (error) {
    console.error('❌ 检测失败:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

/**
 * 摘要命令
 */
async function summaryAction(config: CLIConfig): Promise<void> {
  try {
    // 尝试从输出目录读取摘要
    const summaryPath = path.join(config.outputDir, 'summary.json');

    let summary: ReportSummary;

    if (fs.existsSync(summaryPath)) {
      // 已有摘要文件
      const content = fs.readFileSync(summaryPath, 'utf-8');
      summary = JSON.parse(content);
    } else {
      // 重新运行检测
      const { summary: s } = await runDetection(config);
      summary = s;
    }

    // 输出详细摘要
    console.log('\n📊 详细统计报告');
    console.log('================\n');

    console.log('风险等级分布:');
    console.log(`  高风险: ${summary.highRisk} 人`);
    console.log(`  中风险: ${summary.mediumRisk} 人`);
    console.log(`  低风险: ${summary.lowRisk} 人`);

    if (summary.departmentDistribution.length > 0) {
      console.log('\n科室分布:');
      for (const dept of summary.departmentDistribution) {
        console.log(`  ${dept.department}:`);
        console.log(`    患者总数: ${dept.totalPatients}`);
        console.log(`    嫌疑病例: ${dept.suspicionCases}`);
        console.log(`    嫌疑比例: ${dept.percentage}%`);
      }
    }

    if (summary.financialImpact) {
      console.log('\n财务影响:');
      console.log(`  估算虚报天数: ${summary.financialImpact.estimatedDays} 天`);
      console.log(`  估算虚报费用: ¥${summary.financialImpact.estimatedCost.toLocaleString()}`);
      console.log(`  参考日均费用: ¥${summary.financialImpact.avgDailyCost}`);
    }

    console.log('');

  } catch (error) {
    console.error('❌ 摘要生成失败:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

/**
 * 导出命令
 */
async function exportAction(config: CLIConfig, exportFormat: 'html' | 'json'): Promise<void> {
  try {
    const { cases, summary } = await runDetection(config);

    ensureDir(config.outputDir);

    const outputPath = exportFormat === 'html'
      ? path.join(config.outputDir, 'suspicion-report.html')
      : path.join(config.outputDir, 'suspicion-report.json');

    if (exportFormat === 'html') {
      const { generateHTMLReport } = await import('./report/html.js');
      generateHTMLReport(cases, summary, outputPath);
    } else {
      const { exportToJSON } = await import('./report/json.js');
      exportToJSON(cases, summary, outputPath);
    }

    console.log(`✅ ${exportFormat.toUpperCase()} 报告已导出: ${outputPath}`);

  } catch (error) {
    console.error('❌ 导出失败:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

/**
 * 创建 CLI 程序
 */
function createCLI(): Command {
  const program = new Command();

  program
    .name('bed-detector')
    .description('住院挂床检测器 - 用多源数据交叉验证检测虚假住院')
    .version(VERSION);

  // detect 命令
  program
    .command('detect')
    .description('运行挂床检测并生成报告')
    .option('-d, --data-dir <path>', '数据目录路径', './data')
    .option('-o, --output-dir <path>', '输出目录路径', './output')
    .option('-t, --threshold <number>', '高风险阈值 (0-1)', (val) => parseFloat(val), DEFAULT_CONFIG.confidenceThresholdHigh)
    .option('-f, --format <type>', '输出格式', /^(html|json)$/, 'html')
    .action(async (options) => {
      const config: CLIConfig = {
        dataDir: path.resolve(options.dataDir),
        outputDir: path.resolve(options.outputDir),
        threshold: options.threshold,
        format: options.format,
      };
      await detectAction(config);
    });

  // summary 命令
  program
    .command('summary')
    .description('显示检测结果摘要')
    .option('-d, --data-dir <path>', '数据目录路径', './data')
    .option('-o, --output-dir <path>', '输出目录路径', './output')
    .action(async (options) => {
      const config: CLIConfig = {
        dataDir: path.resolve(options.dataDir),
        outputDir: path.resolve(options.outputDir),
        threshold: DEFAULT_CONFIG.confidenceThresholdHigh,
        format: 'html',
      };
      await summaryAction(config);
    });

  // export 命令
  program
    .command('export')
    .description('导出检测报告')
    .option('-d, --data-dir <path>', '数据目录路径', './data')
    .option('-o, --output-dir <path>', '输出目录路径', './output')
    .option('-f, --format <type>', '导出格式', /^(html|json)$/, 'html')
    .action(async (options) => {
      const config: CLIConfig = {
        dataDir: path.resolve(options.dataDir),
        outputDir: path.resolve(options.outputDir),
        threshold: DEFAULT_CONFIG.confidenceThresholdHigh,
        format: 'html',
      };
      await exportAction(config, options.format);
    });

  return program;
}

// 主入口
const program = createCLI();
program.parse(process.argv);

// 如果没有任何命令，打印帮助
if (process.argv.length === 2) {
  program.help();
}

export default createCLI;
