$(function () {
  const STORAGE_KEY = 'countdown.timers.v1';
  const SORT_KEY = 'countdown.sort.v1';

  let state = loadState();
  let editingId = null;
  let sortBy = localStorage.getItem(SORT_KEY) || 'created';

  $('#sort-by').val(sortBy);
  render();
  setInterval(tickAll, 1000);

  $('#add-form').on('submit', function (e) {
    e.preventDefault();
    const channel = parseField('#channel');
    const minutes = parseField('#minutes');
    const err = validate(channel, minutes, null);
    if (err) return showError(err);

    state.push({
      id: cryptoId(),
      channel: channel,
      minutes: minutes,
      endAt: Date.now() + minutes * 60 * 1000,
      triggered: false
    });
    saveState();
    showError('');
    $('#channel, #minutes').val('');
    $('#channel').focus();
    requestNotifyPermission();
    render();
  });

  $('#reset').on('click', function () {
    $('#channel, #minutes').val('');
    showError('');
    $('#channel').focus();
  });

  $('#sort-by').on('change', function () {
    sortBy = $(this).val();
    localStorage.setItem(SORT_KEY, sortBy);
    render();
  });

  $('#clear-all').on('click', function () {
    if (state.length === 0) return;
    if (!confirm(`確定要清除全部 ${state.length} 筆計時嗎？`)) return;
    state = [];
    editingId = null;
    saveState();
    render();
  });

  $('#timers').on('click', '.btn-edit', function () {
    editingId = $(this).closest('li').data('id');
    render();
    $('.row.editing .edit-channel').focus();
  });

  $('#timers').on('click', '.btn-delete', function () {
    const id = $(this).closest('li').data('id');
    state = state.filter(t => t.id !== id);
    if (editingId === id) editingId = null;
    saveState();
    render();
  });

  $('#timers').on('click', '.btn-cancel', function () {
    editingId = null;
    render();
  });

  $('#timers').on('submit', '.edit-form', function (e) {
    e.preventDefault();
    const $row = $(this).closest('li');
    const id = $row.data('id');
    const channel = parseInt($row.find('.edit-channel').val(), 10);
    const minutes = parseInt($row.find('.edit-minutes').val(), 10);
    const err = validate(channel, minutes, id);
    if (err) {
      $row.find('.row-error').text(err);
      return;
    }
    const t = state.find(x => x.id === id);
    t.channel = channel;
    t.minutes = minutes;
    t.endAt = Date.now() + minutes * 60 * 1000;
    t.triggered = false;
    editingId = null;
    saveState();
    render();
  });

  function parseField(sel) {
    const v = $(sel).val();
    if (v === '' || v == null) return NaN;
    return parseInt(v, 10);
  }

  function validate(channel, minutes, ignoreId) {
    if (!Number.isInteger(channel) || channel < 1) return '頻道必須為正整數';
    if (!Number.isInteger(minutes) || minutes < 1) return '倒數分鐘必須為大於 0 的整數';
    const dup = state.some(t => t.channel === channel && t.id !== ignoreId);
    if (dup) return `頻道 ${channel} 已存在`;
    return null;
  }

  function showError(msg) {
    $('#add-error').text(msg || '');
  }

  function render() {
    const $ul = $('#timers').empty();
    $('#clear-all').prop('disabled', state.length === 0);
    if (state.length === 0) {
      $('#empty').show();
      return;
    }
    $('#empty').hide();

    sortedView().forEach(t => {
      const $li = $('<li>').addClass('row').attr('data-id', t.id);
      if (t.id === editingId) {
        $li.addClass('editing');
        const $form = $('<form>').addClass('edit-form');
        $('<label>').append(
          $('<span>').text('頻道'),
          $('<input type="number" min="1" step="1" required>')
            .addClass('edit-channel')
            .val(t.channel)
        ).appendTo($form);
        $('<label>').append(
          $('<span>').text('分'),
          $('<input type="number" min="1" step="1" required>')
            .addClass('edit-minutes')
            .val(t.minutes)
        ).appendTo($form);
        $('<button type="submit">').text('儲存').appendTo($form);
        $('<button type="button">').addClass('btn-cancel').text('取消').appendTo($form);
        $('<p>').addClass('row-error').appendTo($form);
        $li.append($form);
      } else {
        const remaining = Math.max(0, t.endAt - Date.now());
        if (remaining === 0) $li.addClass('ended');
        $('<span>').addClass('channel').text(`頻道 ${t.channel}`).appendTo($li);
        $('<span>').addClass('remaining').text(formatMMSS(remaining)).appendTo($li);
        $('<span>').addClass('total').text(`(${t.minutes} 分)`).appendTo($li);
        $('<button type="button">').addClass('btn-edit').text('編輯').appendTo($li);
        $('<button type="button">').addClass('btn-delete').text('刪除').appendTo($li);
      }
      $ul.append($li);
    });
  }

  function sortedView() {
    const arr = state.slice();
    const now = Date.now();
    switch (sortBy) {
      case 'channel-asc':
        arr.sort((a, b) => a.channel - b.channel);
        break;
      case 'channel-desc':
        arr.sort((a, b) => b.channel - a.channel);
        break;
      case 'remaining-asc':
        arr.sort((a, b) => Math.max(0, a.endAt - now) - Math.max(0, b.endAt - now));
        break;
      case 'remaining-desc':
        arr.sort((a, b) => Math.max(0, b.endAt - now) - Math.max(0, a.endAt - now));
        break;
    }
    return arr;
  }

  function tickAll() {
    const now = Date.now();
    let changed = false;
    const sortByRemaining = sortBy === 'remaining-asc' || sortBy === 'remaining-desc';

    state.forEach(t => {
      const remaining = Math.max(0, t.endAt - now);
      if (t.id !== editingId) {
        const $li = $(`#timers li[data-id="${t.id}"]`);
        if ($li.length) {
          $li.find('.remaining').text(formatMMSS(remaining));
          if (remaining === 0) $li.addClass('ended');
        }
      }
      if (remaining === 0 && !t.triggered) {
        t.triggered = true;
        changed = true;
        fireAlert(t);
      }
    });
    if (changed) saveState();
    if (sortByRemaining && editingId === null && state.length > 1) reorderDom();
  }

  function reorderDom() {
    const $ul = $('#timers');
    const ordered = sortedView();
    ordered.forEach(t => {
      $ul.append($ul.find(`li[data-id="${t.id}"]`));
    });
  }

  function fireAlert(t) {
    beep();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('倒數結束', { body: `頻道 ${t.channel} 時間到` });
      } catch (_) {
        // Some browsers throw on construct without service worker; ignore.
      }
    }
  }

  let audioCtx = null;
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.4, audioCtx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.8);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.85);
    } catch (_) {
      // Audio not available; silent fallback.
    }
  }

  let notifyAsked = false;
  function requestNotifyPermission() {
    if (notifyAsked) return;
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') {
      notifyAsked = true;
      Notification.requestPermission();
    }
  }

  function formatMMSS(ms) {
    const total = Math.ceil(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      return data.filter(x => x && typeof x.channel === 'number' && typeof x.endAt === 'number');
    } catch (_) {
      return [];
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function cryptoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }
});
