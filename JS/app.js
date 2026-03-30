// =====================
// QuickPay Store — App Logic
// =====================

// ---------- State ----------
let products     = [...defaultProducts];
let cart         = {};
let selectedPM   = 'upi';
let idCounter    = defaultProducts.length + 1;
let orders       = [];
let activeCategory = 'All';
let cameraStream = null;
let scanInterval = null;

// ---------- Navigation ----------
function go(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
  if (screenId === 'screen-admin')    renderAdmin();
  if (screenId === 'screen-customer') { buildFilterChips(); renderCustomerGrid(); }
  if (screenId === 'screen-cart')     renderCart();
  if (screenId === 'screen-payment')  document.getElementById('pay-amount').textContent = getGrand();
  if (screenId === 'screen-orders')   renderOrders();
  if (screenId !== 'screen-customer') stopCamera();
  window.scrollTo(0, 0);
}

// ---------- Admin ----------
function adminTab(tab) {
  ['products', 'add'].forEach(t => {
    document.getElementById('atab-' + t).classList.toggle('active', t === tab);
    document.getElementById('admin-' + t + '-tab').style.display = t === tab ? '' : 'none';
  });
}

function renderAdmin() {
  const el = document.getElementById('admin-products-tab');
  document.getElementById('admin-count').textContent = products.length + ' items';
  if (!products.length) {
    el.innerHTML = '<div class="empty-state"><p>No products yet. Add some!</p></div>';
    return;
  }
  el.innerHTML = products.map(p => `
    <div class="card" style="display:flex;align-items:center;gap:10px;">
      <span style="font-size:24px;">${p.icon}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:500;color:var(--color-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name}</div>
        <div style="font-family:var(--font-mono);font-size:10px;color:var(--color-text-tertiary);">${p.id} · ${p.category}</div>
      </div>
      <div style="text-align:right;flex-shrink:0;">
        <div style="font-size:14px;font-weight:600;color:var(--color-text);">₹${p.price}</div>
        <div style="display:flex;gap:4px;margin-top:4px;">
          <button class="btn btn-sm" onclick="showQR('${p.id}')">QR</button>
          <button class="btn btn-danger btn-sm" onclick="deleteProduct('${p.id}')">✕</button>
        </div>
      </div>
    </div>`).join('');
}

function addProduct() {
  const name  = document.getElementById('p-name').value.trim();
  const price = parseInt(document.getElementById('p-price').value);
  const cat   = document.getElementById('p-cat').value.trim() || 'General';
  const icon  = document.getElementById('p-icon').value.trim() || '📦';
  if (!name || !price) { showSnack('Fill in name and price'); return; }
  const id = 'QP-' + String(idCounter++).padStart(3, '0');
  products.push({ id, name, price, category: cat, icon });
  ['p-name', 'p-price', 'p-cat', 'p-icon'].forEach(i => document.getElementById(i).value = '');
  showSnack('Added ' + id + ' — tap QR to print');
  renderAdmin();
}

function deleteProduct(id) {
  products = products.filter(p => p.id !== id);
  delete cart[id];
  renderAdmin();
  updateCartBadge();
}

// ---------- QR Code ----------
function showQR(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  document.getElementById('qr-title').textContent    = p.icon + ' ' + p.name;
  document.getElementById('qr-subtitle').textContent = p.id + ' · ₹' + p.price;
  document.getElementById('qr-modal').style.display  = 'flex';

  setTimeout(() => {
    const canvas = document.getElementById('qr-canvas');
    const ctx    = canvas.getContext('2d');
    canvas.width = 200; canvas.height = 200;
    ctx.clearRect(0, 0, 200, 200);

    const tmp = document.createElement('div');
    document.body.appendChild(tmp);
    new QRCode(tmp, {
      text: p.id, width: 200, height: 200,
      colorDark: '#000000', colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H
    });
    setTimeout(() => {
      const src = tmp.querySelector('canvas') || tmp.querySelector('img');
      if (src) {
        if (src.tagName === 'CANVAS') { ctx.drawImage(src, 0, 0); }
        else { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0); img.src = src.src; }
      }
      tmp.remove();
    }, 200);
  }, 50);
}

function closeQR(e) {
  if (e.target.id === 'qr-modal') document.getElementById('qr-modal').style.display = 'none';
}

// ---------- Customer / Search ----------
function buildFilterChips() {
  const cats = ['All', ...new Set(products.map(p => p.category))];
  document.getElementById('filter-chips').innerHTML = cats.map(c => `
    <button class="chip ${c === activeCategory ? 'active' : ''}" onclick="setCategory('${c}')">${c}</button>`).join('');
}

function setCategory(c) {
  activeCategory = c;
  buildFilterChips();
  renderCustomerGrid();
}

function renderCustomerGrid() {
  const q  = (document.getElementById('search-q') || {}).value || '';
  const el = document.getElementById('customer-product-grid');
  const filtered = products.filter(p => {
    const matchCat = activeCategory === 'All' || p.category === activeCategory;
    const matchQ   = !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id.toLowerCase().includes(q.toLowerCase());
    return matchCat && matchQ;
  });
  if (!filtered.length) {
    el.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>No products found</p></div>';
    return;
  }
  el.innerHTML = filtered.map(p => `
    <div class="product-card ${cart[p.id] ? 'in-cart' : ''}" onclick="addToCart('${p.id}')">
      <div class="product-icon">${p.icon}</div>
      <div class="product-name">${p.name}</div>
      <div class="product-id">${p.id}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div class="product-price">₹${p.price}</div>
        ${cart[p.id] ? `<div class="pill-qty">${cart[p.id]}</div>` : ''}
      </div>
    </div>`).join('');
}

function scanProduct() {
  const val = document.getElementById('scan-input').value.trim().toUpperCase();
  if (!val) return;
  const p = products.find(x => x.id === val);
  if (!p) { showSnack('Not found: ' + val); return; }
  addToCart(p.id);
  document.getElementById('scan-input').value = '';
}

// ---------- Cart ----------
function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  cart[id] = (cart[id] || 0) + 1;
  updateCartBadge();
  showSnack(p.icon + ' ' + p.name + ' added');
  renderCustomerGrid();
}

function updateCartBadge() {
  const total = Object.values(cart).reduce((a, b) => a + b, 0);
  const badge = document.getElementById('cart-badge');
  badge.textContent    = total;
  badge.style.display  = total > 0 ? 'flex' : 'none';
}

function renderCart() {
  const el      = document.getElementById('cart-list');
  const summary = document.getElementById('cart-summary');
  const keys    = Object.keys(cart).filter(k => cart[k] > 0);
  if (!keys.length) {
    el.innerHTML         = '<div class="empty-state"><p>Your cart is empty</p></div>';
    summary.style.display = 'none';
    return;
  }
  el.innerHTML = '<div class="card">' + keys.map(id => {
    const p = products.find(x => x.id === id);
    if (!p) return '';
    return `<div class="cart-item">
      <span style="font-size:20px;">${p.icon}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:500;">${p.name}</div>
        <div style="font-family:var(--font-mono);font-size:10px;color:var(--color-text-tertiary);">${p.id}</div>
      </div>
      <div class="qty-ctrl">
        <button class="qty-btn" onclick="changeQty('${id}', -1)">−</button>
        <span style="font-size:13px;font-weight:500;min-width:16px;text-align:center;">${cart[id]}</span>
        <button class="qty-btn" onclick="changeQty('${id}', 1)">+</button>
      </div>
      <div style="font-size:13px;font-weight:600;min-width:52px;text-align:right;">₹${p.price * cart[id]}</div>
    </div>`;
  }).join('') + '</div>';

  const sub  = calcSubtotal();
  const tax  = Math.round(sub * 0.18);
  document.getElementById('subtotal').textContent    = '₹' + sub;
  document.getElementById('tax').textContent         = '₹' + tax;
  document.getElementById('grand-total').textContent = '₹' + (sub + tax);
  summary.style.display = 'block';
}

function calcSubtotal() {
  return Object.keys(cart).reduce((a, id) => {
    const p = products.find(x => x.id === id);
    return a + (p ? p.price * (cart[id] || 0) : 0);
  }, 0);
}

function getGrand() {
  const sub = calcSubtotal();
  return '₹' + (sub + Math.round(sub * 0.18));
}

function changeQty(id, delta) {
  cart[id] = (cart[id] || 0) + delta;
  if (cart[id] <= 0) delete cart[id];
  updateCartBadge();
  renderCart();
}

// ---------- Payment ----------
function selectPM(pm) {
  selectedPM = pm;
  ['upi', 'card', 'wallet', 'cod'].forEach(m => {
    document.getElementById('pm-' + m).classList.toggle('selected', m === pm);
  });
  document.getElementById('upi-fields').style.display  = pm === 'upi'  ? '' : 'none';
  document.getElementById('card-fields').style.display = pm === 'card' ? '' : 'none';
}

function processPayment() {
  // ---- Mock payment flow ----
  // To use Razorpay: see js/razorpay-integration.js
  go('screen-processing');
  const orderId  = 'ORD-' + Math.random().toString(36).substr(2, 8).toUpperCase();
  const pmLabels = { upi: 'UPI', card: 'Card', wallet: 'Wallet', cod: 'Cash' };
  const snapshot = Object.keys(cart).map(id => {
    const p = products.find(x => x.id === id);
    return p ? { id, name: p.name, icon: p.icon, price: p.price, qty: cart[id] } : null;
  }).filter(Boolean);
  const sub   = calcSubtotal();
  const grand = sub + Math.round(sub * 0.18);

  setTimeout(() => {
    orders.unshift({ orderId, pm: pmLabels[selectedPM], items: snapshot, sub, grand, date: new Date() });
    document.getElementById('order-id').textContent      = orderId;
    document.getElementById('confirm-pm').textContent    = pmLabels[selectedPM];
    document.getElementById('confirm-items').textContent = snapshot.length + ' item' + (snapshot.length !== 1 ? 's' : '');
    document.getElementById('confirm-amount').textContent = '₹' + grand;
    cart = {};
    updateCartBadge();
    go('screen-confirm');
  }, 2000);
}

// ---------- Orders ----------
function renderOrders() {
  const el = document.getElementById('order-list');
  document.getElementById('order-count').textContent = orders.length;
  if (!orders.length) { el.innerHTML = '<div class="empty-state"><p>No orders yet</p></div>'; return; }
  el.innerHTML = '<div class="card">' + orders.map((o, i) => `
    <div class="order-row" onclick="showOrderDetail(${i})">
      <div>
        <div style="font-size:13px;font-weight:500;">${o.orderId}</div>
        <div style="font-size:11px;color:var(--color-text-tertiary);margin-top:2px;">${o.items.map(x => x.icon).join('')} · ${o.items.length} item${o.items.length !== 1 ? 's' : ''} · ${o.pm}</div>
        <div style="font-size:11px;color:var(--color-text-tertiary);">${o.date.toLocaleString()}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:14px;font-weight:600;">₹${o.grand}</div>
        <span class="badge badge-green" style="margin-top:4px;">Paid</span>
      </div>
    </div>`).join('') + '</div>';
}

function showOrderDetail(i) {
  const o = orders[i];
  document.getElementById('order-modal-content').innerHTML = `
    <div style="margin-bottom:10px;">
      <div class="total-row"><span>Order ID</span><span style="font-family:var(--font-mono);font-size:11px;">${o.orderId}</span></div>
      <div class="total-row"><span>Date</span><span style="font-size:12px;">${o.date.toLocaleString()}</span></div>
      <div class="total-row"><span>Payment</span><span>${o.pm}</span></div>
    </div>
    <div style="border-top:0.5px solid var(--color-border);padding-top:10px;margin-bottom:10px;">
      ${o.items.map(it => `<div class="total-row"><span>${it.icon} ${it.name} ×${it.qty}</span><span>₹${it.price * it.qty}</span></div>`).join('')}
    </div>
    <div class="total-row"><span>Subtotal</span><span>₹${o.sub}</span></div>
    <div class="total-row"><span>GST (18%)</span><span>₹${o.grand - o.sub}</span></div>
    <div class="total-row grand"><span>Total</span><span>₹${o.grand}</span></div>`;
  document.getElementById('order-modal').style.display = 'flex';
}

function closeOrderModal(e) {
  if (e.target.id === 'order-modal') document.getElementById('order-modal').style.display = 'none';
}

// ---------- Camera / QR Scanner ----------
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    cameraStream = stream;
    const video  = document.getElementById('camera-preview');
    video.srcObject     = stream;
    video.style.display = 'block';
    document.getElementById('camera-placeholder').style.display = 'none';
    document.getElementById('stop-camera-btn').style.display    = 'inline-flex';
    document.getElementById('scan-line').style.display          = 'block';
    startQRScan();
  } catch (e) {
    showSnack('Camera access denied or unavailable');
  }
}

function stopCamera() {
  if (cameraStream)  { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  if (scanInterval)  { clearInterval(scanInterval); scanInterval = null; }
  const video = document.getElementById('camera-preview');
  if (video)  { video.style.display = 'none'; video.srcObject = null; }
  const ph = document.getElementById('camera-placeholder');
  const sb = document.getElementById('stop-camera-btn');
  const sl = document.getElementById('scan-line');
  if (ph) ph.style.display = 'block';
  if (sb) sb.style.display = 'none';
  if (sl) sl.style.display = 'none';
}

function startQRScan() {
  const video  = document.getElementById('camera-preview');
  const canvas = document.getElementById('scan-canvas');
  const ctx    = canvas.getContext('2d');
  scanInterval = setInterval(() => {
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width  = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        if (typeof jsQR !== 'undefined') {
          const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
          if (code && code.data) {
            const val = code.data.toUpperCase().trim();
            const p   = products.find(x => x.id === val);
            if (p) { addToCart(p.id); stopCamera(); }
          }
        }
      } catch (e) { /* silent */ }
    }
  }, 300);
}

// ---------- Utils ----------
function newSession() { cart = {}; updateCartBadge(); go('screen-customer'); }

function showSnack(msg) {
  const el = document.getElementById('snack');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2000);
}