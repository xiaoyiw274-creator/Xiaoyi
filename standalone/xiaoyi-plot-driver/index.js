// 剧情推进选择器 (Plot Driver)
// 让模型以"剧情策划"身份生成几个不 OOC 的剧情走向选项，
// 点选后以隐藏注入指令引导下一条回复，避免油腻、生硬的转折。
// 独立版：只包含这一个功能，可与其他小翼插件分开安装。

import { extension_settings, getContext } from '../../../extensions.js';
import { eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';

const MODULE_NAME = 'xiaoyi-plot-driver';
const INJECT_KEY = 'XIAOYI_PLOT_DRIVER';

const DEFAULT_PROMPT = `[暂停扮演，出戏一下。你现在是这部作品的剧情策划，不是任何角色。]
请基于以上对话的最新情境，提出 {{count}} 个后续剧情的发展方向。
硬性要求：
1. 严格符合世界观、已有伏笔和每个角色的性格逻辑，禁止 OOC。
2. 禁止俗套油腻桥段：不要突然壁咚、告白、暧昧升温，不要无缘由的英雄救美；感情线只能按已有节奏走。
3. 这 {{count}} 个方向差异要大，覆盖不同类型（如：顺势推进当前事件 / 引入新事件或新人物 / 制造意外或冲突 / 揭示隐藏信息）。
4. 每个方向一句话（30 字以内），写"发生什么"，不要写台词。
5. 使用与对话正文相同的语言。
只输出编号列表（1. 2. 3. ...），不要输出任何其他内容。`;

const DEFAULT_INJECT = `[剧情引导（此指令对读者不可见，不要在回复中提及）：请让接下来的剧情自然地朝这个方向发展——{{direction}}。要求：以符合角色性格和当前情境的方式过渡，不要生硬跳转；文风与之前保持一致，克制、不油腻、不过度煽情；角色不知道存在这条引导。]`;

const defaultSettings = {
    enabled: true,
    auto: false,          // AI 回复后自动生成选项
    autoTrigger: true,    // 点选后自动让 AI 生成下一条回复
    persistent: false,    // 引导注入是否持续生效（默认一次性）
    count: 3,
    promptTemplate: DEFAULT_PROMPT,
    injectTemplate: DEFAULT_INJECT,
};

let busy = false;
let steerArmed = false;

function getSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = structuredClone(defaultSettings);
    }
    const settings = extension_settings[MODULE_NAME];
    for (const key of Object.keys(defaultSettings)) {
        if (settings[key] === undefined) {
            settings[key] = structuredClone(defaultSettings[key]);
        }
    }
    return settings;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ---------- 生成与解析 ----------

async function quietGenerate(prompt) {
    const ctx = getContext();
    const fn = ctx.generateQuietPrompt;
    if (typeof fn !== 'function') {
        throw new Error('当前 SillyTavern 版本不支持 generateQuietPrompt');
    }
    // 新版 ST 用对象参数，旧版用位置参数，按函数形参个数判断
    if (fn.length <= 1) {
        return await fn({ quietPrompt: prompt, quietToLoud: false, skipWIAN: false });
    }
    return await fn(prompt, false, false);
}

function parseOptions(text, count) {
    const lines = String(text ?? '')
        .split('\n')
        .map(l => l.replace(/\*\*/g, '').trim())
        .filter(Boolean);

    const options = [];
    for (const line of lines) {
        const m = line.match(/^(?:[-*•]|\d+\s*[..、)）::]?)\s*(.+)$/);
        if (m && m[1] && m[1].length > 1) {
            options.push(m[1].trim());
        }
    }
    // 模型没按编号输出时，退回按行取
    const result = options.length > 0 ? options : lines;
    return result.slice(0, Math.max(count, 2));
}

async function generateOptions(manual = true) {
    const settings = getSettings();
    if (!settings.enabled) {
        if (manual) toastr.warning('剧情推进选择器已停用，请在扩展设置里打开', '剧情推进');
        return;
    }
    if (busy) return;

    const ctx = getContext();
    if (!ctx.chat || ctx.chat.length === 0) {
        if (manual) toastr.warning('当前没有聊天内容', '剧情推进');
        return;
    }

    busy = true;
    showPanelLoading();
    try {
        const prompt = settings.promptTemplate.replaceAll('{{count}}', String(settings.count));
        const raw = await quietGenerate(prompt);
        const options = parseOptions(raw, settings.count);
        if (options.length === 0) {
            toastr.error('没解析出有效的剧情选项，模型返回了意外格式', '剧情推进');
            hidePanel();
            return;
        }
        showOptions(options);
    } catch (err) {
        console.error(`[${MODULE_NAME}]`, err);
        toastr.error(String(err?.message ?? err), '剧情推进：生成失败');
        hidePanel();
    } finally {
        busy = false;
    }
}

// ---------- 引导注入 ----------

function armSteer(direction) {
    const settings = getSettings();
    const ctx = getContext();
    const inject = settings.injectTemplate.replaceAll('{{direction}}', direction);
    // IN_CHAT(1)、深度 0、system 角色：贴着最新消息注入，引导下一条回复
    ctx.setExtensionPrompt(INJECT_KEY, inject, 1, 0, false, 0);
    steerArmed = true;
}

function clearSteer() {
    try {
        getContext().setExtensionPrompt(INJECT_KEY, '', 1, 0, false, 0);
    } catch { /* ignore */ }
    steerArmed = false;
}

async function chooseOption(direction) {
    const settings = getSettings();
    armSteer(direction);
    hidePanel();

    if (settings.autoTrigger) {
        try {
            await getContext().executeSlashCommandsWithOptions('/trigger');
        } catch (err) {
            console.error(`[${MODULE_NAME}]`, err);
            toastr.info('引导已注入，请手动发送消息或点继续', '剧情推进');
        }
    } else {
        toastr.success('引导已注入，下一条 AI 回复会朝该方向推进', '剧情推进');
    }
}

// ---------- 选项面板 ----------

function ensurePanel() {
    if ($('#xpd-panel').length) return;
    const panel = $(`
        <div id="xpd-panel" style="display: none;">
            <div class="xpd-header">
                <span class="xpd-title">🎬 剧情走向（点选一个）</span>
                <div class="xpd-header-buttons">
                    <div id="xpd-refresh" class="menu_button fa-solid fa-rotate" title="换一批"></div>
                    <div id="xpd-close" class="menu_button fa-solid fa-xmark" title="关闭"></div>
                </div>
            </div>
            <div id="xpd-options"></div>
        </div>`);
    $('#form_sheld').prepend(panel);
    $('#xpd-refresh').on('click', () => generateOptions(true));
    $('#xpd-close').on('click', hidePanel);
}

function showPanelLoading() {
    ensurePanel();
    $('#xpd-options').html('<div class="xpd-loading"><i class="fa-solid fa-spinner fa-spin"></i> 正在构思剧情走向...</div>');
    $('#xpd-panel').show();
}

function showOptions(options) {
    ensurePanel();
    const $box = $('#xpd-options');
    $box.empty();
    options.forEach((opt, i) => {
        const $chip = $(`<div class="xpd-option" title="点击后按此方向推进剧情"><b>${i + 1}.</b> ${escapeHtml(opt)}</div>`);
        $chip.on('click', () => chooseOption(opt));
        $box.append($chip);
    });
    $('#xpd-panel').show();
}

function hidePanel() {
    $('#xpd-panel').hide();
}

// ---------- 魔杖菜单入口 ----------

function addMenuButton() {
    const button = $(`
        <div id="xpd-menu-item" class="list-group-item flex-container flexGap5 interactable" tabindex="0">
            <div class="fa-solid fa-clapperboard extensionsMenuExtensionButton"></div>
            <span>剧情推进选项</span>
        </div>`);
    button.on('click', () => generateOptions(true));
    $('#extensionsMenu').append(button);
}

// ---------- 设置面板 ----------

function settingsHtml() {
    return `
    <div id="xpd-settings" class="xpd-extension-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>🎬 剧情推进选择器</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label">
                    <input type="checkbox" id="xpd-enabled">
                    <span>启用</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="xpd-auto">
                    <span>AI 回复后自动生成选项（每次多一次 API 调用）</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="xpd-auto-trigger">
                    <span>点选后自动让 AI 继续（取消则只注入引导，等你下一条消息生效）</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="xpd-persistent">
                    <span>引导持续生效（默认只影响下一条回复）</span>
                </label>
                <div class="flex-container alignItemsCenter">
                    <span>选项数量：</span>
                    <input type="number" id="xpd-count" class="text_pole xpd-count" min="2" max="6" step="1">
                </div>
                <hr>
                <div><b>选项生成提示词</b>（<code>{{count}}</code> = 选项数量）</div>
                <textarea id="xpd-prompt" class="text_pole textarea_compact" rows="8"></textarea>
                <div><b>引导注入提示词</b>（<code>{{direction}}</code> = 你点选的方向）</div>
                <textarea id="xpd-inject" class="text_pole textarea_compact" rows="4"></textarea>
                <div class="xpd-buttons">
                    <div id="xpd-reset-prompts" class="menu_button">↩️ 恢复默认提示词</div>
                </div>
                <small>入口：输入框左边的魔杖菜单 → 「剧情推进选项」</small>
            </div>
        </div>
    </div>`;
}

function bindSettingsUi() {
    const settings = getSettings();

    $('#xpd-enabled').prop('checked', settings.enabled).on('change', function () {
        settings.enabled = $(this).prop('checked');
        if (!settings.enabled) { clearSteer(); hidePanel(); }
        saveSettingsDebounced();
    });
    $('#xpd-auto').prop('checked', settings.auto).on('change', function () {
        settings.auto = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#xpd-auto-trigger').prop('checked', settings.autoTrigger).on('change', function () {
        settings.autoTrigger = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#xpd-persistent').prop('checked', settings.persistent).on('change', function () {
        settings.persistent = $(this).prop('checked');
        if (!settings.persistent) clearSteer();
        saveSettingsDebounced();
    });
    $('#xpd-count').val(settings.count).on('input', function () {
        const v = Math.min(6, Math.max(2, Number($(this).val()) || 3));
        settings.count = v;
        saveSettingsDebounced();
    });
    $('#xpd-prompt').val(settings.promptTemplate).on('input', function () {
        settings.promptTemplate = String($(this).val());
        saveSettingsDebounced();
    });
    $('#xpd-inject').val(settings.injectTemplate).on('input', function () {
        settings.injectTemplate = String($(this).val());
        saveSettingsDebounced();
    });
    $('#xpd-reset-prompts').on('click', () => {
        settings.promptTemplate = DEFAULT_PROMPT;
        settings.injectTemplate = DEFAULT_INJECT;
        $('#xpd-prompt').val(DEFAULT_PROMPT);
        $('#xpd-inject').val(DEFAULT_INJECT);
        saveSettingsDebounced();
        toastr.info('已恢复默认提示词', '剧情推进');
    });
}

// ---------- 初始化 ----------

jQuery(async () => {
    getSettings();

    const container = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
    container.append(settingsHtml());
    bindSettingsUi();
    addMenuButton();
    ensurePanel();

    // 生成结束后：一次性引导用完即清
    eventSource.on(event_types.GENERATION_ENDED, () => {
        const settings = getSettings();
        if (steerArmed && !settings.persistent) {
            clearSteer();
        }
    });

    // AI 回复到达后：自动模式下生成新选项
    eventSource.on(event_types.MESSAGE_RECEIVED, () => {
        const settings = getSettings();
        if (settings.enabled && settings.auto && !busy) {
            setTimeout(() => generateOptions(false), 500);
        }
    });

    // 切换聊天：收起面板、清掉引导
    eventSource.on(event_types.CHAT_CHANGED, () => {
        hidePanel();
        clearSteer();
    });

    console.log(`[${MODULE_NAME}] loaded`);
});
