// 小翼酒馆工具箱
// 模块一：角色世界书绑定 —— 给每张角色卡绑定一组全局世界书，切换聊天时自动启用。
// 模块二：剧情推进选择器 —— 见 plot-driver.js。
// 模块三：角色卡更新器 —— 见 char-updater.js。
// 模块四：断线守护 —— 见 guardian.js。
// 模块五：一键搬家（备份/还原）—— 见 backup.js。

import './plot-driver.js';
import './char-updater.js';
import './guardian.js';
import './backup.js';

import { extension_settings, getContext } from '../../../extensions.js';
import { eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';
import { world_names } from '../../../world-info.js';

const MODULE_NAME = 'char-worldbook-binder';

const defaultSettings = {
    enabled: true,        // 切换聊天时自动应用绑定
    notify: true,         // 应用时弹出提示
    replace: true,        // 应用时先清空其他全局世界书（只保留绑定的这组）
    clearUnbound: false,  // 切换到未绑定的角色时，清空全局世界书
    bindings: {},         // { 角色头像文件名: [世界书名, ...] }
};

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

// ---------- 世界书读写（通过 #world_info 多选框，与 ST 内部保持同步） ----------

function getActiveWorldbooks() {
    const values = $('#world_info').val() ?? [];
    return values
        .map(v => world_names[Number(v)])
        .filter(name => name !== undefined);
}

function setActiveWorldbooks(names) {
    const valid = [...new Set(names)].filter(n => world_names.includes(n));
    const indices = valid.map(n => world_names.indexOf(n));

    const current = ($('#world_info').val() ?? []).map(Number).sort((a, b) => a - b);
    const desired = [...indices].sort((a, b) => a - b);
    if (current.length === desired.length && current.every((v, i) => v === desired[i])) {
        return false; // 已经是目标状态，不重复触发
    }

    $('#world_info').val(indices).trigger('change');
    return true;
}

// ---------- 当前聊天对象 ----------

function getCurrentCharacter() {
    const ctx = getContext();
    if (ctx.groupId) return null;
    return ctx.characters?.[ctx.characterId] ?? null;
}

function getCharNameByAvatar(avatar) {
    const ctx = getContext();
    const char = ctx.characters?.find(c => c.avatar === avatar);
    return char?.name ?? avatar;
}

// ---------- 核心：应用绑定 ----------

function applyBindingForCurrentChat(manual = false) {
    const settings = getSettings();
    if (!settings.enabled && !manual) return;

    const ctx = getContext();
    let names = null;
    let who = '';

    if (ctx.groupId) {
        // 群聊：取所有成员绑定的并集
        const group = ctx.groups?.find(g => String(g.id) === String(ctx.groupId));
        if (!group) return;
        const set = new Set();
        for (const member of group.members ?? []) {
            for (const n of settings.bindings[member] ?? []) set.add(n);
        }
        if (set.size === 0) return; // 群里没人有绑定，不动全局设置
        names = [...set];
        who = group.name ?? '群聊';
    } else {
        const char = getCurrentCharacter();
        if (!char) return;
        who = char.name;
        const bound = settings.bindings[char.avatar];
        if (!bound || bound.length === 0) {
            if (settings.clearUnbound) {
                const changed = setActiveWorldbooks([]);
                if (changed && settings.notify) {
                    toastr.info(`「${who}」没有绑定，已清空全局世界书`, '角色世界书绑定');
                }
            }
            return;
        }
        names = bound;
    }

    const missing = names.filter(n => !world_names.includes(n));
    if (missing.length > 0) {
        toastr.warning(`找不到世界书：${missing.join('、')}（可能被改名或删除）`, '角色世界书绑定');
    }

    const target = settings.replace
        ? names
        : [...new Set([...getActiveWorldbooks(), ...names])];

    const changed = setActiveWorldbooks(target);
    if (changed && settings.notify) {
        const applied = names.filter(n => world_names.includes(n));
        toastr.success(`已为「${who}」启用：${applied.join('、')}`, '角色世界书绑定', { timeOut: 4000 });
    }
}

let applyTimer = null;
function applyDebounced() {
    clearTimeout(applyTimer);
    applyTimer = setTimeout(() => applyBindingForCurrentChat(false), 300);
}

// ---------- 设置面板 UI ----------

function panelHtml() {
    return `
    <div id="cwb-settings" class="cwb-extension-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>🌍 角色世界书绑定</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label">
                    <input type="checkbox" id="cwb-enabled">
                    <span>切换聊天时自动启用绑定的世界书</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="cwb-replace">
                    <span>应用时替换全局选择（取消勾选则为追加）</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="cwb-clear-unbound">
                    <span>切换到未绑定的角色时清空全局世界书</span>
                </label>
                <label class="checkbox_label">
                    <input type="checkbox" id="cwb-notify">
                    <span>应用时弹出提示</span>
                </label>
                <hr>
                <div class="cwb-current">
                    <b>当前角色：</b><span id="cwb-current-char">（无）</span>
                </div>
                <div id="cwb-current-binding" class="cwb-current-binding"></div>
                <input type="text" id="cwb-filter" class="text_pole" placeholder="搜索世界书...">
                <div id="cwb-world-list" class="cwb-world-list"></div>
                <div class="cwb-buttons">
                    <div id="cwb-save" class="menu_button" title="把下面勾选的世界书保存为当前角色的绑定">💾 保存绑定</div>
                    <div id="cwb-pick-active" class="menu_button" title="把当前全局启用的世界书填入勾选框">📥 读取当前启用</div>
                    <div id="cwb-apply" class="menu_button" title="立即按绑定启用世界书">▶️ 立即应用</div>
                    <div id="cwb-unbind" class="menu_button" title="删除当前角色的绑定">🗑️ 解除绑定</div>
                </div>
                <hr>
                <div><b>所有绑定</b></div>
                <div id="cwb-overview" class="cwb-overview"></div>
            </div>
        </div>
    </div>`;
}

function renderCurrentChar() {
    const settings = getSettings();
    const ctx = getContext();
    const $name = $('#cwb-current-char');
    const $binding = $('#cwb-current-binding');

    if (ctx.groupId) {
        $name.text('（群聊：自动使用成员绑定的并集）');
        $binding.empty();
        return;
    }

    const char = getCurrentCharacter();
    if (!char) {
        $name.text('（无）');
        $binding.empty();
        return;
    }

    $name.text(char.name);
    const bound = settings.bindings[char.avatar];
    if (bound && bound.length > 0) {
        $binding.html('已绑定：' + bound.map(n => `<span class="cwb-chip">${escapeHtml(n)}</span>`).join(' '));
    } else {
        $binding.text('尚未绑定世界书');
    }
}

function renderWorldList() {
    const settings = getSettings();
    const char = getCurrentCharacter();
    const bound = char ? (settings.bindings[char.avatar] ?? []) : [];
    const filter = String($('#cwb-filter').val() ?? '').toLowerCase();

    const $list = $('#cwb-world-list');
    $list.empty();

    if (!world_names || world_names.length === 0) {
        $list.append('<div class="cwb-empty">没有可用的世界书</div>');
        return;
    }

    for (const name of world_names) {
        if (filter && !name.toLowerCase().includes(filter)) continue;
        const checked = bound.includes(name) ? 'checked' : '';
        $list.append(`
            <label class="checkbox_label cwb-world-item">
                <input type="checkbox" class="cwb-world-check" value="${escapeHtml(name)}" ${checked}>
                <span>${escapeHtml(name)}</span>
            </label>`);
    }
}

function renderOverview() {
    const settings = getSettings();
    const $overview = $('#cwb-overview');
    $overview.empty();

    const entries = Object.entries(settings.bindings).filter(([, books]) => books && books.length > 0);
    if (entries.length === 0) {
        $overview.append('<div class="cwb-empty">还没有任何绑定</div>');
        return;
    }

    for (const [avatar, books] of entries) {
        const name = getCharNameByAvatar(avatar);
        const $row = $(`
            <div class="cwb-overview-row">
                <div class="cwb-overview-info">
                    <b>${escapeHtml(name)}</b>
                    <small>${books.map(b => escapeHtml(b)).join('、')}</small>
                </div>
                <div class="menu_button cwb-overview-delete fa-solid fa-trash-can" title="删除此绑定"></div>
            </div>`);
        $row.find('.cwb-overview-delete').on('click', () => {
            delete settings.bindings[avatar];
            saveSettingsDebounced();
            renderOverview();
            renderCurrentChar();
            renderWorldList();
            toastr.info(`已删除「${name}」的绑定`, '角色世界书绑定');
        });
        $overview.append($row);
    }
}

function renderAll() {
    renderCurrentChar();
    renderWorldList();
    renderOverview();
}

function getCheckedNames() {
    return $('#cwb-world-list .cwb-world-check:checked')
        .map((_, el) => $(el).val())
        .get();
}

function bindUiEvents() {
    const settings = getSettings();

    $('#cwb-enabled').prop('checked', settings.enabled).on('change', function () {
        settings.enabled = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#cwb-replace').prop('checked', settings.replace).on('change', function () {
        settings.replace = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#cwb-clear-unbound').prop('checked', settings.clearUnbound).on('change', function () {
        settings.clearUnbound = $(this).prop('checked');
        saveSettingsDebounced();
    });
    $('#cwb-notify').prop('checked', settings.notify).on('change', function () {
        settings.notify = $(this).prop('checked');
        saveSettingsDebounced();
    });

    $('#cwb-filter').on('input', renderWorldList);

    $('#cwb-save').on('click', () => {
        const char = getCurrentCharacter();
        if (!char) {
            toastr.warning('请先打开一个角色的聊天（群聊不支持直接绑定）', '角色世界书绑定');
            return;
        }
        const names = getCheckedNames();
        if (names.length === 0) {
            delete settings.bindings[char.avatar];
            toastr.info(`未勾选任何世界书，已解除「${char.name}」的绑定`, '角色世界书绑定');
        } else {
            settings.bindings[char.avatar] = names;
            toastr.success(`已为「${char.name}」绑定：${names.join('、')}`, '角色世界书绑定');
        }
        saveSettingsDebounced();
        renderCurrentChar();
        renderOverview();
    });

    $('#cwb-pick-active').on('click', () => {
        const active = getActiveWorldbooks();
        $('#cwb-world-list .cwb-world-check').each(function () {
            $(this).prop('checked', active.includes($(this).val()));
        });
        toastr.info('已把当前全局启用的世界书填入勾选框，点「保存绑定」即可', '角色世界书绑定');
    });

    $('#cwb-apply').on('click', () => applyBindingForCurrentChat(true));

    $('#cwb-unbind').on('click', () => {
        const char = getCurrentCharacter();
        if (!char) return;
        delete settings.bindings[char.avatar];
        saveSettingsDebounced();
        renderAll();
        toastr.info(`已解除「${char.name}」的绑定`, '角色世界书绑定');
    });

    // 打开抽屉时刷新（世界书列表可能变了）
    $('#cwb-settings .inline-drawer-toggle').on('click', () => setTimeout(renderAll, 0));
}

// ---------- 初始化 ----------

jQuery(async () => {
    getSettings();

    const container = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
    container.append(panelHtml());

    bindUiEvents();
    renderAll();

    eventSource.on(event_types.CHAT_CHANGED, () => {
        applyDebounced();
        renderCurrentChar();
        renderWorldList();
    });

    if (event_types.APP_READY) {
        eventSource.on(event_types.APP_READY, () => {
            applyDebounced();
            renderAll();
        });
    }

    console.log(`[${MODULE_NAME}] loaded`);
});
