// 断线守护 (Connection Guardian)
// 独立版：只包含这一个功能，可与其他小翼插件分开安装。
// 针对 iOS 打包版酒馆的"后端错误→黑屏"问题：
// 后端进程被系统冻结/杀掉时，自动检测、显示重连界面、恢复后自动刷新；
// 并持续备份输入框草稿，崩溃重开后自动恢复没发出去的字。

import { extension_settings, getContext } from '../../../extensions.js';
import { eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';

const MODULE_NAME = 'xiaoyi-guardian';
const DRAFT_KEY = 'xiaoyi_guardian_draft';
const DRAFT_MAX_AGE = 2 * 60 * 60 * 1000; // 草稿最长保留 2 小时

const defaultSettings = {
    enabled: true,
    autoReload: true,     // 后端恢复后自动刷新页面
    draftProtect: true,   // 输入框草稿保护
    pingInterval: 15,     // 前台心跳间隔（秒）
};

let backendDown = false;
let retryTimer = null;
let pingTimer = null;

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

// ---------- 后端探测 ----------

async function checkBackend() {
    try {
        const res = await fetch('/version', { method: 'GET', cache: 'no-store' });
        return res.ok;
    } catch {
        try {
            const res = await fetch(window.location.origin + '/', { method: 'HEAD', cache: 'no-store' });
            return res.ok;
        } catch {
            return false;
        }
    }
}

function markDown() {
    if (backendDown) return;
    backendDown = true;
    showOverlay();
    retryTimer = setInterval(async () => {
        const alive = await checkBackend();
        if (!alive) return;
        clearInterval(retryTimer);
        retryTimer = null;
        backendDown = false;
        const settings = getSettings();
        if (settings.autoReload) {
            setOverlayText('后端已恢复，正在刷新...');
            window.location.reload();
        } else {
            hideOverlay();
            toastr.success('后端已恢复，可以继续了', '断线守护');
        }
    }, 3000);
}

// 只观察请求是否网络失败，不改变任何行为
function wrapFetch() {
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
        try {
            return await origFetch(input, init);
        } catch (err) {
            const settings = getSettings();
            if (settings.enabled && !backendDown && err instanceof TypeError) {
                const url = typeof input === 'string' ? input : (input?.url ?? '');
                const sameOrigin = url.startsWith('/') || url.startsWith(window.location.origin);
                if (sameOrigin) {
                    // 二次确认再报警，避免单个请求抖动误判
                    checkBackend().then(alive => { if (!alive) markDown(); });
                }
            }
            throw err;
        }
    };
}

function startPing() {
    stopPing();
    const settings = getSettings();
    if (!settings.enabled) return;
    pingTimer = setInterval(async () => {
        if (document.hidden || backendDown || !getSettings().enabled) return;
        const alive = await checkBackend();
        if (!alive) markDown();
    }, Math.max(5, settings.pingInterval) * 1000);
}

function stopPing() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
}

// ---------- 重连悬浮层 ----------

function ensureOverlay() {
    if ($('#xg-overlay').length) return;
    const overlay = $(`
        <div id="xg-overlay" style="display:none;">
            <div class="xg-box">
                <div class="xg-spinner"><i class="fa-solid fa-heart-pulse fa-beat"></i></div>
                <div id="xg-text">后端没响应（大概率是被 iOS 冻结了），正在自动重连...</div>
                <div class="xg-tip">你输入框里的字已经自动备份，恢复后会找回来</div>
                <div id="xg-manual" class="menu_button">🔄 手动刷新</div>
            </div>
        </div>`);
    $('body').append(overlay);
    $('#xg-manual').on('click', () => window.location.reload());
}

function showOverlay() {
    ensureOverlay();
    $('#xg-overlay').css('display', 'flex');
}

function hideOverlay() {
    $('#xg-overlay').hide();
}

function setOverlayText(text) {
    $('#xg-text').text(text);
}

// ---------- 草稿保护 ----------

let draftTimer = null;

function saveDraft() {
    const settings = getSettings();
    if (!settings.draftProtect) return;
    const text = String($('#send_textarea').val() ?? '');
    try {
        if (text.trim().length === 0) {
            localStorage.removeItem(DRAFT_KEY);
            return;
        }
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
            text,
            chatId: getContext().chatId ?? null,
            time: Date.now(),
        }));
    } catch { /* localStorage 满了就算了 */ }
}

function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

function restoreDraft() {
    const settings = getSettings();
    if (!settings.draftProtect) return;
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw);
        if (!draft?.text) return;
        if (Date.now() - (draft.time ?? 0) > DRAFT_MAX_AGE) { clearDraft(); return; }

        const $box = $('#send_textarea');
        const current = String($box.val() ?? '');
        if (current.trim().length > 0) return; // 已经有内容就不覆盖

        const ctx = getContext();
        if (draft.chatId && ctx.chatId && draft.chatId !== ctx.chatId) return; // 不是同一个聊天不乱塞

        $box.val(draft.text).trigger('input');
        toastr.info('已找回上次没发出去的草稿', '断线守护', { timeOut: 5000 });
    } catch { /* ignore */ }
}

function bindDraftEvents() {
    $(document).on('input', '#send_textarea', () => {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 300);
    });
    // 消息发出去了，草稿使命完成
    eventSource.on(event_types.MESSAGE_SENT, clearDraft);
}

// ---------- 设置面板 ----------

function settingsHtml() {
    return `
    <div id="xg-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>🛡️ 断线守护</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <p>专治 iOS 打包版酒馆的"后端错误→黑屏"：后端被系统冻结时自动检测并重连，恢复后自动刷新；输入框的字实时备份，重开后自动找回。</p>
                <label class="checkbox_label">
                    <input type="checkbox" id="xg-enabled">
                    <span>启用断线检测</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="xg-auto-reload">
                    <span>后端恢复后自动刷新页面</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="xg-draft">
                    <span>输入框草稿保护</span>
                </label>
                <div class="flex-container alignItemsCenter">
                    <span>心跳检测间隔（秒）：</span>
                    <input type="number" id="xg-interval" class="text_pole" min="5" max="120" step="5">
                </div>
                <small>注意：如果整个页面彻底死掉（连这个守护层都弹不出来），说明是 App 的显示层崩了，扩展救不了，只能重开 App——但草稿依然会在重开后找回。</small>
            </div>
        </div>
    </div>`;
}

function bindSettingsUi() {
    const settings = getSettings();

    $('#xg-enabled').prop('checked', settings.enabled).on('change', function () {
        settings.enabled = $(this).prop('checked');
        saveSettingsDebounced();
        startPing();
    });
    $('#xg-auto-reload').prop('checked', settings.autoReload).on('change', function () {
        settings.autoReload = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#xg-draft').prop('checked', settings.draftProtect).on('change', function () {
        settings.draftProtect = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#xg-interval').val(settings.pingInterval).on('input', function () {
        settings.pingInterval = Math.min(120, Math.max(5, Number($(this).val()) || 15));
        saveSettingsDebounced();
        startPing();
    });
}

// ---------- 初始化 ----------

jQuery(async () => {
    getSettings();

    const container = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
    container.append(settingsHtml());
    bindSettingsUi();
    ensureOverlay();
    wrapFetch();
    bindDraftEvents();
    startPing();

    // 从后台切回来时立刻查一次后端（iOS 冻结最常发生在这时暴露）
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && getSettings().enabled && !backendDown) {
            checkBackend().then(alive => { if (!alive) markDown(); });
        }
    });

    // 页面加载完恢复草稿（等聊天加载完再试一次，chatId 才拿得到）
    setTimeout(restoreDraft, 2000);
    eventSource.on(event_types.CHAT_CHANGED, () => setTimeout(restoreDraft, 500));

    console.log(`[${MODULE_NAME}] loaded`);
});
