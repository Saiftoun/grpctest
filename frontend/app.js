"use strict";

const API_BASE = location.protocol === "file:" ? "http://127.0.0.1:8000" : "";
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  token: localStorage.getItem("minicart_token"),
  email: localStorage.getItem("minicart_email"),
  products: [],
  cart: new Map(),
};

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function formatPrice(value) {
  const n = Number(value);
  return Number.isFinite(n) ? money.format(n) : `₹${value}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function formatDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function emojiFor(name = "") {
  const n = name.toLowerCase();
  if (n.includes("macbook") || n.includes("laptop") || n.includes("ipad") || n.includes("tablet")) return "💻";
  if (n.includes("galaxy") || n.includes("phone") || n.includes("s24")) return "📱";
  if (n.includes("headphone") || n.includes("wh-1000")) return "🎧";
  if (n.includes("watch")) return "⌚";
  if (n.includes("mouse")) return "🖱️";
  if (n.includes("nike") || n.includes("sneaker") || n.includes("shoes")) return "👟";
  if (n.includes("jeans")) return "👖";
  if (n.includes("fryer")) return "🍳";
  if (n.includes("tv")) return "📺";
  if (n.includes("vacuum") || n.includes("dyson")) return "🧹";
  if (n.includes("airdopes") || n.includes("earbud")) return "🎵";
  if (n.includes("backpack")) return "🎒";
  if (n.includes("printer") || n.includes("canon")) return "🖨️";
  return "🛍️";
}

/* ---------------- API ---------------- */
async function api(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    if (data && data.detail) {
      detail = Array.isArray(data.detail)
        ? data.detail.map((d) => d.msg || d).join(", ")
        : data.detail;
    }
    throw new Error(detail);
  }
  return data;
}

/* ---------------- JWT helpers ---------------- */
function tokenValid(token) {
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp * 1000 > Date.now() : true;
  } catch {
    return false;
  }
}
function isLoggedIn() { return tokenValid(state.token); }

function setSession(token, email) {
  state.token = token;
  state.email = email || null;
  localStorage.setItem("minicart_token", token);
  if (email) localStorage.setItem("minicart_email", email);
  updateAuthUI();
}
function clearSession() {
  state.token = null;
  state.email = null;
  localStorage.removeItem("minicart_token");
  localStorage.removeItem("minicart_email");
  updateAuthUI();
}
function updateAuthUI() {
  const btn = $("#accountBtn");
  if (isLoggedIn()) {
    btn.textContent = "Sign out";
    btn.title = state.email || "Signed in";
  } else {
    btn.textContent = "Sign in";
    btn.title = "";
  }
}

/* ---------------- Toasts ---------------- */
function toast(message, type = "success") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${type === "error" ? "⚠️" : "✅"}</span><span>${escapeHtml(message)}</span>`;
  $("#toasts").appendChild(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 250);
  }, 3200);
}

/* ---------------- Products ---------------- */
function skeletonCard() {
  return `<article class="product-card skeleton">
    <div class="product-thumb"></div>
    <div class="product-body">
      <div class="sk sk-line"></div>
      <div class="sk sk-line"></div>
      <div class="sk sk-line short"></div>
    </div>
  </article>`;
}

async function loadProducts() {
  const grid = $("#productGrid");
  grid.innerHTML = Array.from({ length: 8 }, skeletonCard).join("");
  try {
    const data = await api("/products");
    state.products = data.products || [];
    $("#statProducts").textContent = state.products.length;
    renderProducts();
  } catch (err) {
    grid.innerHTML = `<div class="empty-state"><span class="emoji">🔌</span>Could not load products.<br><span class="small">${escapeHtml(err.message)}</span></div>`;
    toast(err.message, "error");
  }
}

function renderProducts() {
  const grid = $("#productGrid");
  if (!state.products.length) {
    grid.innerHTML = `<div class="empty-state"><span class="emoji">📦</span>No products available yet.</div>`;
    return;
  }
  grid.innerHTML = state.products.map(productCard).join("");
}

function productCard(product) {
  const stock = product.available_stock;
  let badge = `<span class="badge badge-stock">${stock} in stock</span>`;
  if (stock === 0) badge = `<span class="badge badge-out">Out of stock</span>`;
  else if (stock <= 5) badge = `<span class="badge badge-low">Only ${stock} left</span>`;

  return `<article class="product-card">
    <div class="product-thumb">${emojiFor(product.name)}</div>
    <div class="product-body">
      <h3 class="product-name">${escapeHtml(product.name)}</h3>
      <p class="product-desc">${escapeHtml(product.description || "No description")}</p>
      <div class="product-meta">
        <span class="price">${formatPrice(product.price)}</span>
        ${badge}
      </div>
      <button class="btn btn-primary add-btn" data-add="${product.id}" ${stock === 0 ? "disabled" : ""}>
        ${stock === 0 ? "Unavailable" : "Add to cart"}
      </button>
    </div>
  </article>`;
}

/* ---------------- Cart ---------------- */
function addToCart(id) {
  const product = state.products.find((p) => p.id === id);
  if (!product) return;
  const entry = state.cart.get(id) || { product, qty: 0 };
  if (entry.qty >= product.available_stock) {
    toast("No more stock available for this item.", "error");
    return;
  }
  entry.qty += 1;
  state.cart.set(id, entry);
  updateCartUI();
  toast(`${product.name} added to cart`);
}

function changeQty(id, delta) {
  const entry = state.cart.get(id);
  if (!entry) return;
  const next = entry.qty + delta;
  if (next <= 0) {
    state.cart.delete(id);
  } else if (next > entry.product.available_stock) {
    toast("Reached available stock limit.", "error");
    return;
  } else {
    entry.qty = next;
  }
  updateCartUI();
}

function removeFromCart(id) {
  state.cart.delete(id);
  updateCartUI();
}

function cartTotal() {
  let total = 0;
  for (const { product, qty } of state.cart.values()) {
    total += Number(product.price) * qty;
  }
  return total;
}

function cartCount() {
  let count = 0;
  for (const { qty } of state.cart.values()) count += qty;
  return count;
}

function updateCartUI() {
  $("#cartCount").textContent = cartCount();
  $("#cartTotal").textContent = formatPrice(cartTotal());
  renderCart();
}

function renderCart() {
  const container = $("#cartItems");
  if (!state.cart.size) {
    container.innerHTML = `<div class="cart-empty"><span class="emoji">🛒</span>Your cart is empty.<br><span class="small">Add a few products to get started.</span></div>`;
    return;
  }
  container.innerHTML = [...state.cart.values()].map(({ product, qty }) => `
    <div class="cart-item">
      <div class="cart-item-thumb">${emojiFor(product.name)}</div>
      <div class="cart-item-info">
        <span class="cart-item-name">${escapeHtml(product.name)}</span>
        <span class="cart-item-price">${formatPrice(product.price)} · ${product.available_stock} in stock</span>
        <div class="qty">
          <button data-dec="${product.id}" aria-label="Decrease">−</button>
          <span>${qty}</span>
          <button data-inc="${product.id}" aria-label="Increase">+</button>
        </div>
      </div>
      <button class="remove-btn" data-remove="${product.id}" aria-label="Remove">🗑️</button>
    </div>`).join("");
}

/* ---------------- Drawer / Modals ---------------- */
function openDrawer() {
  $("#cartDrawer").classList.add("open");
  $("#cartDrawer").setAttribute("aria-hidden", "false");
  $("#overlay").hidden = false;
}
function closeDrawer() {
  $("#cartDrawer").classList.remove("open");
  $("#cartDrawer").setAttribute("aria-hidden", "true");
  $("#overlay").hidden = true;
}
function openModal(id) { $(`#${id}`).hidden = false; }
function closeModal(id) { $(`#${id}`).hidden = true; }

function switchAuthTab(tab) {
  $$(".tab").forEach((t) => t.classList.toggle("is-active", t.dataset.tab === tab));
  $("#loginForm").hidden = tab !== "login";
  $("#registerForm").hidden = tab !== "register";
  $("#authTitle").textContent = tab === "login" ? "Welcome back" : "Create your account";
}

/* ---------------- Orders ---------------- */
function renderOrder(order) {
  const items = (order.items || []).map((it) => `
    <div class="order-line">
      <span>Product #${it.product_id}</span>
      <span class="muted">qty ${it.quantity}</span>
      <span>${formatPrice(it.unit_price)}</span>
    </div>`).join("");

  return `
    <div class="order-summary">
      <div><span>Order</span><strong>#${order.id}</strong></div>
      <div><span>Status</span><strong class="order-status">${escapeHtml(order.status)}</strong></div>
      <div><span>Total</span><strong>${formatPrice(order.total_amount)}</strong></div>
      <div><span>Placed</span><strong>${escapeHtml(formatDate(order.created_at))}</strong></div>
    </div>
    <div class="order-lines">${items || '<p class="muted small">No items.</p>'}</div>`;
}

function showOrder(order, title) {
  $("#orderTitle").textContent = title || `Order #${order.id}`;
  $("#orderResult").innerHTML = renderOrder(order);
  openModal("orderModal");
}

async function lookupOrder(event) {
  event.preventDefault();
  if (!isLoggedIn()) {
    openModal("authModal");
    switchAuthTab("login");
    toast("Please sign in to view orders.", "error");
    return;
  }
  const id = Number($("#orderIdInput").value);
  if (!Number.isInteger(id) || id <= 0) {
    toast("Enter a valid order ID.", "error");
    return;
  }
  const btn = event.target.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const order = await api(`/orders/${id}`, {
      headers: { Authorization: `Bearer ${state.token}` },
    });
    showOrder(order, `Order #${order.id}`);
  } catch (err) {
    $("#orderResult").innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

function newIdempotencyKey() {
  const rnd = (crypto.randomUUID && crypto.randomUUID()) ||
    (Date.now().toString(36) + Math.random().toString(36).slice(2));
  return `web-${rnd}`.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 120);
}

async function checkout() {
  if (!state.cart.size) { toast("Your cart is empty.", "error"); return; }
  if (!isLoggedIn()) {
    closeDrawer();
    openModal("authModal");
    switchAuthTab("login");
    toast("Please sign in to place an order.", "error");
    return;
  }
  const items = [...state.cart.values()].map(({ product, qty }) => ({
    product_id: product.id,
    quantity: qty,
  }));
  const btn = $("#checkoutBtn");
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Placing order…";
  try {
    const order = await api("/orders", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${state.token}`,
        "Idempotency-Key": newIdempotencyKey(),
      },
      body: JSON.stringify({ items }),
    });
    state.cart.clear();
    updateCartUI();
    closeDrawer();
    showOrder(order, `Order #${order.id} confirmed`);
    toast(`Order #${order.id} confirmed!`);
    loadProducts();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

/* ---------------- Auth flow ---------------- */
async function handleLogin(event) {
  event.preventDefault();
  const form = event.target;
  const btn = form.querySelector("button[type=submit]");
  const email = form.email.value.trim();
  const password = form.password.value;
  btn.disabled = true;
  try {
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setSession(data.access_token, email);
    closeModal("authModal");
    form.reset();
    toast(`Welcome back, ${email}`);
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

async function handleRegister(event) {
  event.preventDefault();
  const form = event.target;
  const btn = form.querySelector("button[type=submit]");
  const payload = {
    name: form.name.value.trim(),
    email: form.email.value.trim(),
    password: form.password.value,
  };
  btn.disabled = true;
  try {
    await api("/auth/register", { method: "POST", body: JSON.stringify(payload) });
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: payload.email, password: payload.password }),
    });
    setSession(data.access_token, payload.email);
    closeModal("authModal");
    form.reset();
    toast(`Account created. Welcome, ${payload.name}!`);
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- Wiring ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  $("#productGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-add]");
    if (btn) addToCart(Number(btn.dataset.add));
  });

  $("#cartItems").addEventListener("click", (e) => {
    const dec = e.target.closest("[data-dec]");
    const inc = e.target.closest("[data-inc]");
    const rem = e.target.closest("[data-remove]");
    if (dec) changeQty(Number(dec.dataset.dec), -1);
    if (inc) changeQty(Number(inc.dataset.inc), 1);
    if (rem) removeFromCart(Number(rem.dataset.remove));
  });

  $("#cartBtn").addEventListener("click", openDrawer);
  $("#cartClose").addEventListener("click", closeDrawer);
  $("#overlay").addEventListener("click", closeDrawer);
  $("#checkoutBtn").addEventListener("click", checkout);

  $("#accountBtn").addEventListener("click", () => {
    if (isLoggedIn()) {
      clearSession();
      toast("Signed out.");
    } else {
      openModal("authModal");
      switchAuthTab("login");
    }
  });

  const openOrders = () => {
    openModal("orderModal");
    $("#orderTitle").textContent = "Track an order";
    $("#orderResult").innerHTML = "";
  };
  $("#ordersBtn").addEventListener("click", openOrders);
  $("#heroOrdersBtn").addEventListener("click", openOrders);

  $("#refreshBtn").addEventListener("click", loadProducts);
  $("#loginForm").addEventListener("submit", handleLogin);
  $("#registerForm").addEventListener("submit", handleRegister);
  $("#orderLookupForm").addEventListener("submit", lookupOrder);

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchAuthTab(tab.dataset.tab));
  });
  $$("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  $$(".modal").forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal.id);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeDrawer();
    $$(".modal").forEach((m) => { if (!m.hidden) closeModal(m.id); });
  });

  updateAuthUI();
  updateCartUI();
  loadProducts();
});
