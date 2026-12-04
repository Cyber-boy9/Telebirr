// ==========================================
// 0. SHARED ACCOUNT BALANCE STATE (Syncs Home & Send Money)
// ==========================================
const DEFAULT_BALANCE = 2000.98;
const SERVICE_FEE_CENTS = 100; // 1.00 ETB in cents for exact decimal math
const RECENT_RECEIVERS_KEY = 'tb_recent_receivers';
const MAX_RECENT_RECEIVERS = 10;

function getWalletBalanceCents() {
  const saved = localStorage.getItem('tb_wallet_balance');
  if (saved === null) {
    localStorage.setItem('tb_wallet_balance', DEFAULT_BALANCE.toFixed(2));
    return Math.round(DEFAULT_BALANCE * 100);
  }
  const parsed = parseFloat(saved);
  if (Number.isNaN(parsed)) return Math.round(DEFAULT_BALANCE * 100);
  return Math.round(parsed * 100);
}

function getWalletBalance() {
  return getWalletBalanceCents() / 100;
}

function setWalletBalanceCents(newBalanceCents) {
  const safeCents = Math.max(0, Math.round(newBalanceCents));
  localStorage.setItem('tb_wallet_balance', (safeCents / 100).toFixed(2));
}

function setWalletBalance(newBalance) {
  setWalletBalanceCents(Math.round(newBalance * 100));
}

function formatCentsToETB(cents) {
  return (cents / 100).toFixed(2);
}

// ==========================================
// 0B. RECENT RECEIVERS PERSISTENCE & RENDERING
// ==========================================
function getRecentReceivers() {
  try {
    const raw = localStorage.getItem(RECENT_RECEIVERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(item => item && typeof item.phone === 'string' && item.phone.length >= 9);
  } catch (err) {
    return [];
  }
}

function saveRecentReceiver(phoneNineDigits, name) {
  const cleanedPhone = String(phoneNineDigits || '').replace(/\D/g, '').slice(0, 9);
  if (cleanedPhone.length < 9) return;

  const resolvedName = (name && String(name).trim()) || resolveRecipientName(cleanedPhone) || 'Unknown';
  const existing = getRecentReceivers().filter(item => item.phone !== cleanedPhone);
  const updated = [
    {
      phone: cleanedPhone,
      name: resolvedName,
      updatedAt: Date.now()
    },
    ...existing
  ].slice(0, MAX_RECENT_RECEIVERS);

  localStorage.setItem(RECENT_RECEIVERS_KEY, JSON.stringify(updated));
  renderRecentReceivers();
}

function clearRecentReceivers() {
  localStorage.removeItem(RECENT_RECEIVERS_KEY);
  renderRecentReceivers();
  showToast('Recent receivers cleared');
}

function selectRecentReceiver(phoneNineDigits, savedName) {
  const cleanedPhone = String(phoneNineDigits || '').replace(/\D/g, '').slice(0, 9);
  if (cleanedPhone.length < 9) return;

  const phoneField = document.getElementById('phoneInput');
  if (phoneField) {
    phoneField.value = cleanedPhone;
    validatePhoneInput(phoneField);
  }

  currentEnteredPhone = cleanedPhone;
  currentRecipientName = resolveRecipientName(cleanedPhone) !== 'Unknown'
    ? resolveRecipientName(cleanedPhone)
    : (savedName || 'Unknown');

  document.getElementById('recipientName').textContent = currentRecipientName;
  document.getElementById('recipientPhone').textContent = `251${currentEnteredPhone}`;

  currentInputAmount = '';
  document.getElementById('amountDisplay').textContent = '';
  updateOkButtonState();

  document.getElementById('phoneView').style.display = 'none';
  document.getElementById('amountView').classList.add('active');
}

function renderRecentReceivers() {
  const listCard = document.getElementById('recentListCard');
  const emptyState = document.getElementById('recentEmptyState');
  const clearBtn = document.getElementById('recentClearBtn');
  if (!listCard || !emptyState) return;

  const receivers = getRecentReceivers();

  if (receivers.length === 0) {
    listCard.innerHTML = '';
    listCard.classList.remove('show');
    emptyState.classList.remove('hidden');
    if (clearBtn) clearBtn.classList.remove('visible');
    return;
  }

  emptyState.classList.add('hidden');
  listCard.classList.add('show');
  if (clearBtn) clearBtn.classList.add('visible');

  listCard.innerHTML = '';
  receivers.forEach((item) => {
    const displayName = resolveRecipientName(item.phone) !== 'Unknown'
      ? resolveRecipientName(item.phone)
      : (item.name || 'Unknown');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-receiver-row';
    btn.addEventListener('click', () => selectRecentReceiver(item.phone, displayName));

    const left = document.createElement('div');
    left.className = 'recent-receiver-left';

    const avatar = document.createElement('div');
    avatar.className = 'recent-receiver-avatar';
    avatar.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="#FFFFFF"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6"/></svg>`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'recent-receiver-name';
    nameSpan.textContent = displayName;

    left.appendChild(avatar);
    left.appendChild(nameSpan);

    const chevron = document.createElement('span');
    chevron.className = 'recent-receiver-chevron';
    chevron.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;

    btn.appendChild(left);
    btn.appendChild(chevron);
    listCard.appendChild(btn);
  });
}

// ==========================================
// 0C. SWIPEABLE BANNER CAROUSELS (Send Money & Receipt)
// ==========================================
function initBannerCarousel({ viewportId, trackId, dotsId, dotSelector }) {
  const viewport = document.getElementById(viewportId);
  const track = document.getElementById(trackId);
  const dotsContainer = document.getElementById(dotsId);
  if (!viewport || !track) return;

  const slides = Array.from(track.children);
  const slideCount = slides.length;
  if (slideCount <= 1) return;

  const dots = dotsContainer ? Array.from(dotsContainer.querySelectorAll(dotSelector)) : [];
  let activeIndex = 0;
  let startX = 0;
  let deltaX = 0;
  let isDragging = false;
  let hasMoved = false;

  function applyPosition(index, offsetPx = 0) {
    const clamped = Math.max(0, Math.min(slideCount - 1, index));
    const width = viewport.clientWidth || 1;
    const baseTranslate = -clamped * width;
    track.style.transform = `translate3d(${baseTranslate + offsetPx}px, 0, 0)`;
  }

  function setSlide(index) {
    activeIndex = Math.max(0, Math.min(slideCount - 1, index));
    track.classList.remove('dragging');
    applyPosition(activeIndex, 0);
    dots.forEach((dot, idx) => {
      dot.classList.toggle('active', idx === activeIndex);
    });
  }

  dots.forEach((dot, idx) => {
    dot.addEventListener('click', (e) => {
      e.stopPropagation();
      setSlide(idx);
    });
  });

  function onDragStart(clientX) {
    startX = clientX;
    deltaX = 0;
    isDragging = true;
    hasMoved = false;
    track.classList.add('dragging');
  }

  function onDragMove(clientX) {
    if (!isDragging) return;
    deltaX = clientX - startX;
    if (Math.abs(deltaX) > 6) {
      hasMoved = true;
    }
    // Gentle resistance at edges
    let resistedDelta = deltaX;
    if ((activeIndex === 0 && deltaX > 0) || (activeIndex === slideCount - 1 && deltaX < 0)) {
      resistedDelta = deltaX * 0.3;
    }
    applyPosition(activeIndex, resistedDelta);
  }

  function onDragEnd() {
    if (!isDragging) return;
    isDragging = false;
    track.classList.remove('dragging');

    const threshold = Math.min(50, (viewport.clientWidth || 300) * 0.18);
    if (deltaX < -threshold && activeIndex < slideCount - 1) {
      setSlide(activeIndex + 1);
    } else if (deltaX > threshold && activeIndex > 0) {
      setSlide(activeIndex - 1);
    } else {
      setSlide(activeIndex);
    }
  }

  // Touch events
  viewport.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length === 1) {
      onDragStart(e.touches[0].clientX);
    }
  }, { passive: true });

  viewport.addEventListener('touchmove', (e) => {
    if (!isDragging || !e.touches || e.touches.length !== 1) return;
    const dx = Math.abs(e.touches[0].clientX - startX);
    if (dx > 8 && e.cancelable) {
      e.preventDefault();
    }
    onDragMove(e.touches[0].clientX);
  }, { passive: false });

  viewport.addEventListener('touchend', onDragEnd);
  viewport.addEventListener('touchcancel', onDragEnd);

  // Mouse pointer drag support for desktop testing
  viewport.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    onDragStart(e.clientX);

    const handleMouseMove = (moveEvent) => onDragMove(moveEvent.clientX);
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      onDragEnd();
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  });

  viewport.addEventListener('click', () => {
    if (hasMoved) {
      hasMoved = false;
      return;
    }
    const currentSlide = slides[activeIndex];
    const toastMsg = currentSlide?.dataset?.toast;
    if (toastMsg) showToast(toastMsg);
  });

  window.addEventListener('resize', () => applyPosition(activeIndex, 0));
  setSlide(0);
}

// Sync displayed balance on index.html load & init recent receivers + banner carousels
document.addEventListener('DOMContentLoaded', () => {
  const mainBalEl = document.getElementById('mainBal');
  if (mainBalEl) {
    mainBalEl.textContent = getWalletBalance().toFixed(2);
  }
  renderRecentReceivers();

  initBannerCarousel({
    viewportId: 'sendBannerViewport',
    trackId: 'sendBannerTrack',
    dotsId: 'sendBannerDots',
    dotSelector: '.fayda-dot'
  });

  initBannerCarousel({
    viewportId: 'receiptBannerViewport',
    trackId: 'receiptBannerTrack',
    dotsId: 'receiptBannerDots',
    dotSelector: '.receipt-dot'
  });
});

// ==========================================
// 1. BALANCE VISIBILITY TOGGLE
// ==========================================
const balanceState = { mainBal: true, endekiseBal: true, rewardBal: true };

function toggleBalance(elementId, fallbackValue, btn) {
  const el = document.getElementById(elementId);
  if (!el) return;
  balanceState[elementId] = !balanceState[elementId];

  const actualValue = elementId === 'mainBal'
    ? getWalletBalance().toFixed(2)
    : fallbackValue;

  if (balanceState[elementId]) {
    el.textContent = actualValue;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>`;
  } else {
    el.textContent = '****';
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
  }
}

// ==========================================
// 2. LANGUAGE DROPDOWN
// ==========================================
function toggleLangMenu(event) {
  event.stopPropagation();
  const wrapper = document.getElementById('langWrapper');
  if (wrapper) wrapper.classList.toggle('open');
}

function selectLanguage(langName, optionBtn) {
  const langText = document.getElementById('langText');
  if (langText) langText.textContent = langName;
  document.querySelectorAll('.lang-option').forEach(btn => {
    btn.classList.remove('selected');
    const check = btn.querySelector('.check');
    if (check) check.textContent = '';
  });
  optionBtn.classList.add('selected');
  const check = optionBtn.querySelector('.check');
  if (check) check.textContent = '✓';
  const wrapper = document.getElementById('langWrapper');
  if (wrapper) wrapper.classList.remove('open');
  showToast(`Language: ${langName}`);
}

document.addEventListener('click', () => {
  const wrapper = document.getElementById('langWrapper');
  if (wrapper) wrapper.classList.remove('open');
});

// ==========================================
// 3. SEND MONEY MODAL CONTROLS (HOMEPAGE)
// ==========================================
function toggleSendModal(show) {
  const modal = document.getElementById('sendModalBackdrop');
  if (!modal) return;
  if (show) modal.classList.add('show');
  else modal.classList.remove('show');
}

// ==========================================
// 4. CONTACTS DICTIONARY & PHONE INPUT FLOW
// ==========================================
const contactsDictionary = {
  "923761596": "Abesan",
  "914177184": "Firafis",
  "911223344": "Abebe Kebede",
  "933445566": "Chala Tadesse",
  "988776655": "Tigist Bekele",
  "945682646": "Getachew",
  "967452731": "Amanuel"
};

function resolveRecipientName(rawPhoneNineDigits) {
  const cleaned = String(rawPhoneNineDigits || "").replace(/\D/g, '');
  if (Object.prototype.hasOwnProperty.call(contactsDictionary, cleaned)) {
    return contactsDictionary[cleaned];
  }
  return "Unknown";
}

function formatTransactionTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
}

function generateTransactionNumber(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * chars.length);
    result += chars[idx];
  }
  return result;
}

let currentEnteredPhone = "";
let currentRecipientName = "Unknown";
let currentInputAmount = "";
let pendingOriginalCents = 0;
let pendingTotalCents = 0;
let currentEnteredPin = "";
let isProcessingPin = false;

let lastReceiptData = {
  amountText: "-2.00",
  feeText: "-1.00 ETB",
  timestamp: "",
  recipientName: "Unknown",
  phone: "",
  txNumber: "DKT5T8TPEF"
};

function validatePhoneInput(input) {
  input.value = input.value.replace(/\D/g, '');
  const nextBtn = document.getElementById('nextBtn');
  if (!nextBtn) return;
  if (input.value.length >= 9) {
    nextBtn.classList.add('active');
    nextBtn.removeAttribute('disabled');
  } else {
    nextBtn.classList.remove('active');
    nextBtn.setAttribute('disabled', 'true');
  }
}

function handleNextClick() {
  const phoneField = document.getElementById('phoneInput');
  if (!phoneField) return;

  currentEnteredPhone = phoneField.value.trim();
  currentRecipientName = resolveRecipientName(currentEnteredPhone);

  document.getElementById('recipientName').textContent = currentRecipientName;
  document.getElementById('recipientPhone').textContent = `251${currentEnteredPhone}`;

  currentInputAmount = "";
  document.getElementById('amountDisplay').textContent = "";
  updateOkButtonState();

  document.getElementById('phoneView').style.display = 'none';
  document.getElementById('amountView').classList.add('active');
}

function backToPhoneView() {
  document.getElementById('amountView').classList.remove('active');
  document.getElementById('phoneView').style.display = 'flex';
  renderRecentReceivers();
}

// ==========================================
// 5. CUSTOM KEYPAD, CONFIRMATION, PIN, LOADING, RECEIPT & QR FLOW
// ==========================================
function setAmountKeypadHidden(hidden) {
  const amountKeypad = document.getElementById('amountKeypad');
  if (amountKeypad) {
    amountKeypad.style.visibility = hidden ? 'hidden' : 'visible';
  }
}

function showLoadingOverlay(show) {
  const loader = document.getElementById('loadingBackdrop');
  if (!loader) return;
  if (show) loader.classList.add('show');
  else loader.classList.remove('show');
}

function updateOkButtonState() {
  const okBtn = document.getElementById('keypadOkBtn');
  if (!okBtn) return;
  const val = parseFloat(currentInputAmount);
  if (!isNaN(val) && val > 0) {
    okBtn.classList.add('active');
  } else {
    okBtn.classList.remove('active');
  }
}

function pressKey(val) {
  const display = document.getElementById('amountDisplay');
  if (!display) return;

  if (val === 'del') {
    currentInputAmount = currentInputAmount.slice(0, -1);
  } else if (val === 'ok') {
    const numericAmount = parseFloat(currentInputAmount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      showToast('Please enter a valid amount');
    } else {
      openConfirmationModal(numericAmount);
    }
    return;
  } else {
    if (val === '.' && currentInputAmount.includes('.')) return;
    if (currentInputAmount === "" && val === '.') {
      currentInputAmount = "0.";
    } else {
      if (currentInputAmount.includes('.')) {
        const decimals = currentInputAmount.split('.')[1];
        if (decimals && decimals.length >= 2) return;
      }
      if (currentInputAmount.length < 8) {
        currentInputAmount += val;
      }
    }
  }

  display.textContent = currentInputAmount;
  updateOkButtonState();
}

function openConfirmationModal(originalAmount) {
  const originalCents = Math.round(originalAmount * 100);
  const totalCents = originalCents + SERVICE_FEE_CENTS;
  const availableCents = getWalletBalanceCents();

  pendingOriginalCents = originalCents;
  pendingTotalCents = totalCents;

  const recipientName = resolveRecipientName(currentEnteredPhone);
  currentRecipientName = recipientName;

  document.getElementById('confTitle').textContent = `Send Money to ${recipientName}`;
  document.getElementById('confTotalDisplay').innerHTML = `${formatCentsToETB(totalCents)} <span>ETB</span>`;
  document.getElementById('confOriginalAmount').textContent = `${formatCentsToETB(originalCents)}ETB`;
  document.getElementById('confServiceFee').textContent = `${formatCentsToETB(SERVICE_FEE_CENTS)}ETB`;
  document.getElementById('confAvailableBalance').textContent = `Available Balance:${formatCentsToETB(availableCents)}ETB`;

  const modal = document.getElementById('confModalBackdrop');
  if (modal) modal.classList.add('show');
}

function closeConfModal() {
  const modal = document.getElementById('confModalBackdrop');
  if (modal) modal.classList.remove('show');
}

function updatePinOkButtonState() {
  const pinOkBtn = document.getElementById('pinKeypadOkBtn');
  if (!pinOkBtn) return;
  if (currentEnteredPin.length === 6) {
    pinOkBtn.classList.add('active');
  } else {
    pinOkBtn.classList.remove('active');
  }
}

function executeTransfer() {
  closeConfModal();

  isProcessingPin = false;
  currentEnteredPin = "";
  updatePinDisplay();
  updatePinOkButtonState();
  setAmountKeypadHidden(true);

  const pinModal = document.getElementById('pinModalBackdrop');
  if (pinModal) {
    document.getElementById('pinModalAmount').innerHTML = `${formatCentsToETB(pendingTotalCents)} <span>ETB</span>`;
    pinModal.classList.add('show');
  }
}

function closePinModal() {
  if (isProcessingPin) return;
  const pinModal = document.getElementById('pinModalBackdrop');
  if (pinModal) pinModal.classList.remove('show');
  currentEnteredPin = "";
  updatePinDisplay();
  updatePinOkButtonState();
  setAmountKeypadHidden(false);
}

function getQrImageElement() {
  return document.getElementById('paymentQrImage');
}

function getQrExportCanvas(imgEl) {
  try {
    const width = imgEl.naturalWidth || imgEl.width || 400;
    const height = imgEl.naturalHeight || imgEl.height || 400;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(imgEl, 0, 0, width, height);
    ctx.getImageData(0, 0, 1, 1);
    return exportCanvas;
  } catch (err) {
    return null;
  }
}

function triggerDirectFileDownload(href, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = href;
  link.target = '_blank';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function buildFullReceiptCanvas(imgEl, receiptData) {
  try {
    const scale = 2;
    const logicalWidth = 420;
    const logicalHeight = 800;
    const canvas = document.createElement('canvas');
    canvas.width = logicalWidth * scale;
    canvas.height = logicalHeight * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    const centerX = logicalWidth / 2;

    const circleY = 74;
    const circleRadius = 29;
    ctx.fillStyle = '#8DC63F';
    ctx.beginPath();
    ctx.arc(centerX, circleY, circleRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(centerX - 11, circleY + 0.5);
    ctx.lineTo(centerX - 3, circleY + 8.5);
    ctx.lineTo(centerX + 12.5, circleY - 7.5);
    ctx.stroke();

    ctx.fillStyle = '#8DC63F';
    ctx.font = '500 16px "Roboto", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Successful', centerX, circleY + 46);

    const amountDomText = document.getElementById('receiptAmount')?.textContent?.trim();
    const rawAmountText = amountDomText || receiptData.amountText || '-2.00';
    const numericAmount = rawAmountText.startsWith('-') ? rawAmountText : `-${rawAmountText}`;

    ctx.fillStyle = '#6E7177';
    ctx.font = '400 15px "Roboto", "Inter", sans-serif';
    ctx.fillText('Payment Method', centerX, 174);

    const amountY = 216;
    const amountFont = '400 38px "Roboto", "Inter", sans-serif';
    const unitFont = '400 14px "Roboto", "Inter", sans-serif';
    const unitText = '(ETB)';

    ctx.font = amountFont;
    const numWidth = ctx.measureText(numericAmount).width;
    ctx.font = unitFont;
    const unitWidth = ctx.measureText(unitText).width;
    const gap = 6;
    const totalAmountRowWidth = numWidth + gap + unitWidth;
    const amountStartX = centerX - totalAmountRowWidth / 2;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111111';
    ctx.font = amountFont;
    ctx.fillText(numericAmount, amountStartX, amountY);

    ctx.fillStyle = '#555555';
    ctx.font = unitFont;
    ctx.fillText(unitText, amountStartX + numWidth + gap, amountY - 2);

    const leftX = 32;
    const rightX = logicalWidth - 32;
    const dividerY = 258;

    ctx.strokeStyle = '#EEEEEE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, dividerY);
    ctx.lineTo(rightX, dividerY);
    ctx.stroke();

    const txTime = document.getElementById('receiptTime')?.textContent?.trim() || receiptData.timestamp || '2026/11/29 17:35:14';
    const txTo = document.getElementById('receiptTo')?.textContent?.trim() || receiptData.recipientName || 'Firafis';
    const txNumber = document.getElementById('receiptNumber')?.textContent?.trim() || receiptData.txNumber || 'DKT5T8TPEF';

    const rows = [
      { label: 'Transaction Time:', value: txTime },
      { label: 'Transaction Type:', value: 'Transfer Money' },
      { label: 'Transaction To:', value: txTo },
      { label: 'Transaction Number:', value: txNumber },
      { label: 'Service Fee:', value: document.getElementById('receiptFee')?.textContent?.trim() || receiptData.feeText || '-1.00 ETB' }
    ];

    let rowY = dividerY + 34;
    const rowStep = 44;

    rows.forEach((row) => {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9E9E9E';
      ctx.font = '400 14.5px "Roboto", "Inter", sans-serif';
      ctx.fillText(row.label, leftX, rowY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#222222';
      ctx.font = '400 14.5px "Roboto", "Inter", sans-serif';
      ctx.fillText(row.value, rightX, rowY);

      rowY += rowStep;
    });

    const frameSize = 214;
    const frameX = centerX - frameSize / 2;
    const frameY = rowY + 18;

    ctx.fillStyle = '#F2F3F5';
    drawRoundedRect(ctx, frameX, frameY, frameSize, frameSize, 16);
    ctx.fill();

    const qrInnerSize = 176;
    const qrInnerX = centerX - qrInnerSize / 2;
    const qrInnerY = frameY + (frameSize - qrInnerSize) / 2;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrInnerX, qrInnerY, qrInnerSize, qrInnerSize);

    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      ctx.drawImage(imgEl, qrInnerX, qrInnerY, qrInnerSize, qrInnerSize);
    }

    ctx.fillStyle = '#6E7177';
    ctx.font = '400 15px "Roboto", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Payment QR Code', centerX, frameY + frameSize + 28);

    ctx.getImageData(0, 0, 1, 1);
    return canvas;
  } catch (err) {
    return null;
  }
}

function downloadFullReceiptImage() {
  const imgEl = getQrImageElement();
  const txRef = document.getElementById('receiptNumber')?.textContent?.trim() || lastReceiptData.txNumber || 'TELEBIRR_RECEIPT';

  const exportCanvas = buildFullReceiptCanvas(imgEl, lastReceiptData);
  if (exportCanvas) {
    triggerDirectFileDownload(exportCanvas.toDataURL('image/png'), `telebirr-receipt-${txRef}.png`);
    showToast('Receipt saved as PNG');
    return;
  }

  if (imgEl && (imgEl.currentSrc || imgEl.src)) {
    triggerDirectFileDownload(imgEl.currentSrc || imgEl.src, `telebirr-qr-${txRef}.jpg`);
    showToast('Saved QR image (serve locally for full PNG)');
  } else {
    showToast('Unable to export receipt image');
  }
}

function openPaymentQrScreen() {
  const qrScreen = document.getElementById('paymentQrScreen');
  if (qrScreen) qrScreen.classList.add('show');
}

function closePaymentQrScreen() {
  const qrScreen = document.getElementById('paymentQrScreen');
  if (qrScreen) qrScreen.classList.remove('show');
}

function downloadPaymentQrCode() {
  const imgEl = getQrImageElement();
  if (!imgEl) return;

  const txRef = lastReceiptData.txNumber || 'TELEBIRR_QR';

  if (imgEl.complete && imgEl.naturalWidth > 0) {
    const exportCanvas = getQrExportCanvas(imgEl);
    if (exportCanvas) {
      triggerDirectFileDownload(exportCanvas.toDataURL('image/png'), `telebirr-qr-${txRef}.png`);
      showToast('QR Code downloaded');
      return;
    }
  }

  triggerDirectFileDownload(imgEl.currentSrc || imgEl.src, `telebirr-qr-${txRef}.jpg`);
  showToast('QR Code downloaded');
}

async function sharePaymentQrCode() {
  const imgEl = getQrImageElement();
  if (!imgEl) return;

  const txRef = lastReceiptData.txNumber || 'TELEBIRR_QR';
  const shareText = `telebirr Payment QR (${txRef})`;

  if (navigator.share && imgEl.complete && imgEl.naturalWidth > 0) {
    const exportCanvas = getQrExportCanvas(imgEl);
    if (exportCanvas && exportCanvas.toBlob) {
      exportCanvas.toBlob(async (blob) => {
        if (!blob) {
          copyQrPayloadFallback(shareText);
          return;
        }
        const file = new File([blob], `telebirr-qr-${txRef}.png`, { type: 'image/png' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: 'Payment QR Code',
              text: shareText,
              files: [file]
            });
            showToast('QR Code shared');
            return;
          }
          await navigator.share({
            title: 'Payment QR Code',
            text: shareText
          });
          showToast('Shared');
        } catch (err) {
          if (err && err.name !== 'AbortError') {
            copyQrPayloadFallback(shareText);
          }
        }
      }, 'image/png');
      return;
    }
  }

  copyQrPayloadFallback(shareText);
}

function copyQrPayloadFallback(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('QR reference copied to clipboard');
    }).catch(() => {
      showToast('Use Download to save QR image');
    });
  } else {
    showToast('Use Download to save QR image');
  }
}

function openReceiptScreen(amountCents, feeCents, recipientName, txNumber, txTimestamp) {
  const formattedNeg = `-${formatCentsToETB(amountCents)}`;
  const formattedFee = `-${formatCentsToETB(feeCents)} ETB`;

  lastReceiptData = {
    amountText: formattedNeg,
    feeText: formattedFee,
    timestamp: txTimestamp,
    recipientName,
    phone: currentEnteredPhone,
    txNumber
  };

  document.getElementById('receiptAmount').textContent = formattedNeg;
  document.getElementById('receiptFee').textContent = formattedFee;
  document.getElementById('receiptTime').textContent = txTimestamp;
  document.getElementById('receiptTo').textContent = recipientName;
  document.getElementById('receiptNumber').textContent = txNumber;

  const receiptEl = document.getElementById('receiptScreen');
  if (receiptEl) {
    receiptEl.classList.add('show');
  }
}

function finishReceiptAndGoHome() {
  window.location.replace('./index.html');
}

function submitPinTransfer() {
  const currentBalanceCents = getWalletBalanceCents();

  if (pendingTotalCents > currentBalanceCents) {
    showLoadingOverlay(false);
    isProcessingPin = false;
    setAmountKeypadHidden(false);
    showToast('Insufficient balance');
    return;
  }

  const updatedBalanceCents = currentBalanceCents - pendingTotalCents;
  setWalletBalanceCents(updatedBalanceCents);

  const txTimestamp = formatTransactionTimestamp(new Date());
  const txNumber = generateTransactionNumber(10);
  const recipientName = resolveRecipientName(currentEnteredPhone);

  saveRecentReceiver(currentEnteredPhone, recipientName);

  showLoadingOverlay(false);
  isProcessingPin = false;
  setAmountKeypadHidden(false);

  openReceiptScreen(pendingOriginalCents, SERVICE_FEE_CENTS, recipientName, txNumber, txTimestamp);
}

function startPinProcessing() {
  if (isProcessingPin) return;
  isProcessingPin = true;

  const pinModal = document.getElementById('pinModalBackdrop');
  if (pinModal) pinModal.classList.remove('show');

  currentEnteredPin = "";
  updatePinDisplay();
  updatePinOkButtonState();
  showLoadingOverlay(true);

  setTimeout(() => {
    submitPinTransfer();
  }, 1800);
}

function pressPinKey(val) {
  if (isProcessingPin || val === '.') return;

  if (val === 'del') {
    currentEnteredPin = currentEnteredPin.slice(0, -1);
  } else if (val === 'ok') {
    if (currentEnteredPin.length < 6) {
      showToast('Please enter your 6-digit PIN');
      return;
    }
    startPinProcessing();
    return;
  } else {
    if (currentEnteredPin.length < 6) {
      currentEnteredPin += val;
    }
  }

  updatePinDisplay();
  updatePinOkButtonState();

  if (currentEnteredPin.length === 6) {
    setTimeout(() => {
      startPinProcessing();
    }, 200);
  }
}

function updatePinDisplay() {
  for (let i = 0; i < 6; i++) {
    const box = document.getElementById(`pin${i}`);
    if (!box) continue;
    box.textContent = i < currentEnteredPin.length ? "•" : "";
  }
}

// ==========================================
// 6. BOTTOM NAV & TOAST
// ==========================================
function setActiveNav(clickedEl, tabName) {
  document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
  clickedEl.classList.add('active');
  showToast(`${tabName} tab selected`);
}

let toastTimeout;
function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 1800);
}

