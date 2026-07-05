/* ============================================
   JSON 合并工具 - 应用逻辑
   ============================================ */

// ========== DOM 元素引用 ==========
const $ = (sel) => document.querySelector(sel);
const targetEditor = $('#target-editor');
const sourceEditor = $('#source-editor');
const resultEditor = $('#result-editor');
const targetStatus = $('#target-status');
const sourceStatus = $('#source-status');
const targetLines = $('#target-lines');
const sourceLines = $('#source-lines');
const resultPlaceholder = $('#result-placeholder');
const resultSection = $('#result-section');
const resultBadge = $('#result-badge');
const toastContainer = $('#toast-container');

// 当前结果是否为压缩状态
let isMinified = false;
// 存储最后一次合并的结果对象
let lastMergeResult = null;

// ========== JSON 校验与状态更新 ==========

/**
 * 实时校验编辑器内的JSON，并更新状态指示器
 */
function validateEditor(textarea, statusEl, linesEl) {
  const value = textarea.value.trim();

  // 更新行数
  const lineCount = textarea.value ? textarea.value.split('\n').length : 0;
  linesEl.textContent = `${lineCount} 行`;

  if (!value) {
    statusEl.textContent = '等待输入';
    statusEl.className = 'status';
    return null;
  }

  try {
    const parsed = JSON.parse(value);
    statusEl.textContent = 'JSON 格式正确';
    statusEl.className = 'status valid';
    return parsed;
  } catch (e) {
    // 提取错误位置信息
    const match = e.message.match(/position\s+(\d+)/i);
    const pos = match ? `（位置 ${match[1]}）` : '';
    statusEl.textContent = `格式错误 ${pos}`;
    statusEl.className = 'status invalid';
    return null;
  }
}

// 绑定实时校验
targetEditor.addEventListener('input', () => {
  validateEditor(targetEditor, targetStatus, targetLines);
});

sourceEditor.addEventListener('input', () => {
  validateEditor(sourceEditor, sourceStatus, sourceLines);
});

// ========== 格式化 ==========

function formatEditor(textarea) {
  const value = textarea.value.trim();
  if (!value) return;

  try {
    const parsed = JSON.parse(value);
    textarea.value = JSON.stringify(parsed, null, 2);
    showToast('已格式化', 'success');
  } catch (e) {
    showToast('JSON 格式有误，无法格式化', 'error');
  }

  // 触发重新校验
  textarea.dispatchEvent(new Event('input'));
}

// ========== 深度合并逻辑 ==========

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

/**
 * 深度合并两个JSON对象
 * @param {Object} target - 目标对象
 * @param {Object} source - 要合并的源对象
 * @param {string} arrayStrategy - 数组策略：concat | replace | unique
 * @returns {Object} 合并后的新对象
 */
function deepMerge(target, source, arrayStrategy = 'concat') {
  const result = structuredClone(target);

  for (const key of Object.keys(source)) {
    if (key in result) {
      // 两边都有这个 key
      if (isPlainObject(result[key]) && isPlainObject(source[key])) {
        // 两边都是对象 → 递归合并
        result[key] = deepMerge(result[key], source[key], arrayStrategy);
      } else if (Array.isArray(result[key]) && Array.isArray(source[key])) {
        // 两边都是数组 → 按策略处理
        switch (arrayStrategy) {
          case 'concat':
            result[key] = [...result[key], ...source[key]];
            break;
          case 'replace':
            result[key] = structuredClone(source[key]);
            break;
          case 'unique':
            // 对基本类型去重，对对象类型用JSON序列化去重
            const seen = new Set();
            const merged = [...result[key], ...source[key]];
            result[key] = merged.filter(item => {
              const serialized = typeof item === 'object' ? JSON.stringify(item) : String(item);
              if (seen.has(serialized)) return false;
              seen.add(serialized);
              return true;
            });
            break;
          default:
            result[key] = [...result[key], ...source[key]];
        }
      } else {
        // 类型不同或基本类型 → 直接覆盖
        result[key] = structuredClone(source[key]);
      }
    } else {
      // 新 key → 直接添加
      result[key] = structuredClone(source[key]);
    }
  }

  return result;
}

/**
 * 浅层合并（只合并第一层）
 */
function shallowMerge(target, source) {
  return { ...structuredClone(target), ...structuredClone(source) };
}

// ========== 合并操作 ==========

function doMerge() {
  // 校验输入
  const targetValue = targetEditor.value.trim();
  const sourceValue = sourceEditor.value.trim();

  if (!targetValue) {
    showToast('请先输入目标 JSON', 'error');
    targetEditor.focus();
    return;
  }
  if (!sourceValue) {
    showToast('请输入要追加的 JSON 片段', 'error');
    sourceEditor.focus();
    return;
  }

  let targetObj, sourceObj;

  try {
    targetObj = JSON.parse(targetValue);
  } catch (e) {
    showToast('目标 JSON 格式有误', 'error');
    targetEditor.focus();
    return;
  }

  try {
    sourceObj = JSON.parse(sourceValue);
  } catch (e) {
    showToast('追加片段 JSON 格式有误', 'error');
    sourceEditor.focus();
    return;
  }

  // 校验类型 —— 必须是对象才能合并
  if (!isPlainObject(targetObj) || !isPlainObject(sourceObj)) {
    // 如果两个都是数组，也允许合并
    if (Array.isArray(targetObj) && Array.isArray(sourceObj)) {
      const arrayStrategy = document.querySelector('input[name="array-strategy"]:checked').value;
      let result;
      switch (arrayStrategy) {
        case 'concat':
          result = [...targetObj, ...sourceObj];
          break;
        case 'replace':
          result = sourceObj;
          break;
        case 'unique':
          const seen = new Set();
          result = [...targetObj, ...sourceObj].filter(item => {
            const serialized = typeof item === 'object' ? JSON.stringify(item) : String(item);
            if (seen.has(serialized)) return false;
            seen.add(serialized);
            return true;
          });
          break;
        default:
          result = [...targetObj, ...sourceObj];
      }
      showResult(result);
      return;
    }

    showToast('只能合并两个 JSON 对象或两个 JSON 数组', 'error');
    return;
  }

  // 获取策略
  const mergeStrategy = document.querySelector('input[name="merge-strategy"]:checked').value;
  const arrayStrategy = document.querySelector('input[name="array-strategy"]:checked').value;

  // 执行合并
  let result;
  if (mergeStrategy === 'deep') {
    result = deepMerge(targetObj, sourceObj, arrayStrategy);
  } else {
    result = shallowMerge(targetObj, sourceObj);
  }

  showResult(result);
}

function showResult(result) {
  lastMergeResult = result;
  isMinified = false;

  const json = JSON.stringify(result, null, 2);
  resultEditor.value = json;
  resultEditor.style.display = 'block';
  resultPlaceholder.style.display = 'none';

  // 计算统计信息
  const keyCount = countKeys(result);
  resultBadge.textContent = `${keyCount} 个字段`;
  resultBadge.style.display = 'inline-block';

  // 动画效果
  resultSection.classList.add('has-result', 'animate-in');
  setTimeout(() => resultSection.classList.remove('animate-in'), 400);

  // 滚动到结果
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  showToast('✅ 合并完成', 'success');
}

function countKeys(obj) {
  if (Array.isArray(obj)) return obj.length;
  let count = 0;
  for (const key of Object.keys(obj)) {
    count++;
    if (isPlainObject(obj[key])) {
      count += countKeys(obj[key]);
    }
  }
  return count;
}

// ========== 结果操作 ==========

// 复制结果
async function copyResult() {
  const value = resultEditor.value;
  if (!value) {
    showToast('没有可复制的内容', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(value);
    showToast('✅ 已复制到剪贴板', 'success');

    // 按钮反馈
    const btn = $('#result-copy');
    btn.classList.add('copied');
    setTimeout(() => btn.classList.remove('copied'), 1500);
  } catch (e) {
    // 降级方案
    resultEditor.select();
    document.execCommand('copy');
    showToast('✅ 已复制到剪贴板', 'success');
  }
}

// 导出结果
function downloadResult() {
  const value = resultEditor.value;
  if (!value) {
    showToast('没有可导出的内容', 'error');
    return;
  }

  const blob = new Blob([value], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;

  // 生成文件名（带时间戳）
  const now = new Date();
  const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  a.download = `merged_${ts}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showToast('✅ 文件已导出', 'success');
}

// 切换压缩/展开
function toggleMinify() {
  if (!lastMergeResult) return;

  isMinified = !isMinified;
  if (isMinified) {
    resultEditor.value = JSON.stringify(lastMergeResult);
    $('#result-toggle .btn-label').textContent = '展开';
  } else {
    resultEditor.value = JSON.stringify(lastMergeResult, null, 2);
    $('#result-toggle .btn-label').textContent = '压缩';
  }
}

// ========== 文件操作 ==========

const fileInput = $('#file-input');
let fileTarget = null; // 记录打开文件要填充到哪个编辑器

function openFile(targetTextarea) {
  fileTarget = targetTextarea;
  fileInput.click();
}

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    if (fileTarget) {
      fileTarget.value = event.target.result;
      fileTarget.dispatchEvent(new Event('input'));

      // 尝试自动格式化
      try {
        const parsed = JSON.parse(event.target.result);
        fileTarget.value = JSON.stringify(parsed, null, 2);
        fileTarget.dispatchEvent(new Event('input'));
      } catch (e) {
        // 不是合法JSON也没关系，保持原样
      }

      showToast(`已加载文件: ${file.name}`, 'success');
    }
  };
  reader.readAsText(file);

  // 重置 input，允许重复选择同一文件
  fileInput.value = '';
});

// ========== 拖拽文件 ==========

function setupDropZone(dropZone, overlay, textarea) {
  let dragCounter = 0;

  dropZone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    overlay.classList.add('active');
  });

  dropZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      overlay.classList.remove('active');
    }
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCounter = 0;
    overlay.classList.remove('active');

    const file = e.dataTransfer.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      textarea.value = event.target.result;
      textarea.dispatchEvent(new Event('input'));

      // 尝试格式化
      try {
        const parsed = JSON.parse(event.target.result);
        textarea.value = JSON.stringify(parsed, null, 2);
        textarea.dispatchEvent(new Event('input'));
      } catch (err) {
        // 保持原样
      }

      showToast(`已加载文件: ${file.name}`, 'success');
    };
    reader.readAsText(file);
  });
}

// 初始化拖拽区域
setupDropZone($('#target-drop-zone'), $('#target-drop-overlay'), targetEditor);
setupDropZone($('#source-drop-zone'), $('#source-drop-overlay'), sourceEditor);

// ========== 示例数据 ==========

function loadDemo() {
  targetEditor.value = JSON.stringify({
    "model_list": [
      {
        "model_name": "gpt-4",
        "litellm_params": {
          "model": "openai/gpt-4",
          "api_key": "sk-xxx"
        }
      }
    ],
    "general_settings": {
      "master_key": "sk-master",
      "alerting": ["slack"]
    }
  }, null, 2);

  sourceEditor.value = JSON.stringify({
    "allowed_openai_params": ["thinking", "context_management"],
    "litellm_settings": {
      "drop_params": true
    },
    "general_settings": {
      "max_budget": 100,
      "budget_duration": "30d"
    }
  }, null, 2);

  targetEditor.dispatchEvent(new Event('input'));
  sourceEditor.dispatchEvent(new Event('input'));

  showToast('已加载示例数据', 'success');
}

// ========== Toast 通知 ==========

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  // 自动消失
  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 250);
  }, 2500);
}

// ========== 事件绑定 ==========

// 合并按钮
$('#merge-btn').addEventListener('click', doMerge);

// 格式化按钮
$('#target-format').addEventListener('click', () => formatEditor(targetEditor));
$('#source-format').addEventListener('click', () => formatEditor(sourceEditor));

// 清空按钮
$('#target-clear').addEventListener('click', () => {
  targetEditor.value = '';
  targetEditor.dispatchEvent(new Event('input'));
});

$('#source-clear').addEventListener('click', () => {
  sourceEditor.value = '';
  sourceEditor.dispatchEvent(new Event('input'));
});

// 全部清空
$('#btn-clear-all').addEventListener('click', () => {
  targetEditor.value = '';
  sourceEditor.value = '';
  resultEditor.value = '';
  resultEditor.style.display = 'none';
  resultPlaceholder.style.display = 'flex';
  resultBadge.style.display = 'none';
  resultSection.classList.remove('has-result');
  lastMergeResult = null;

  targetEditor.dispatchEvent(new Event('input'));
  sourceEditor.dispatchEvent(new Event('input'));

  showToast('已清空所有内容', 'success');
});

// 打开文件
$('#target-open').addEventListener('click', () => openFile(targetEditor));

// 示例数据
$('#btn-demo').addEventListener('click', loadDemo);

// 结果操作
$('#result-copy').addEventListener('click', copyResult);
$('#result-download').addEventListener('click', downloadResult);
$('#result-toggle').addEventListener('click', toggleMinify);

// ========== 快捷键 ==========

document.addEventListener('keydown', (e) => {
  // Ctrl/Cmd + Enter → 合并
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    doMerge();
  }

  // Ctrl/Cmd + Shift + C → 复制结果
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'C') {
    e.preventDefault();
    copyResult();
  }
});

// ========== Tab 键支持 ==========

function handleTab(textarea, e) {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(end);
    textarea.selectionStart = textarea.selectionEnd = start + 2;
    textarea.dispatchEvent(new Event('input'));
  }
}

targetEditor.addEventListener('keydown', (e) => handleTab(targetEditor, e));
sourceEditor.addEventListener('keydown', (e) => handleTab(sourceEditor, e));

// ========== 页面加载完成 ==========
console.log('JSON 合并工具已加载 ✓');
