/* Selvi Sweets storefront. Catalog, identity, shipping and orders are server-authoritative. */
(() => {
  "use strict";

  const config = window.SELVI_CONFIG || {};
  const STORAGE = {
    cart: "selvi.cart.v2"
  };
  const seedProducts = [
    { id: "laddu", name: "Golden Laddu", category: "sweets", price: 450, image: "assets/laddu.svg", alt: "Golden Indian laddus" },
    { id: "palkova", name: "Virudhunagar Palkova", category: "sweets", price: 450, image: "assets/palkova.svg", alt: "Traditional creamy Indian sweet" },
    { id: "mysorepak", name: "Mysorepak", category: "sweets", price: 450, image: "assets/mysorepak.svg", alt: "Traditional Mysorepak sweet" },
    { id: "paalalwa", name: "Paal Alwa", category: "sweets", price: 450, image: "assets/paal-alwa.svg", alt: "Rich milk halwa" },
    { id: "murukku", name: "Ribbon Murukku", category: "snacks", price: 430, image: "assets/murukku.svg", alt: "Traditional murukku" },
    { id: "mixture", name: "Madras Mixture", category: "snacks", price: 430, image: "assets/mixture.svg", alt: "Indian snack mixture" },
    { id: "pakoda", name: "Kara Pakoda", category: "snacks", price: 430, image: "assets/pakoda.svg", alt: "Pakoda snack" },
    { id: "bananachips", name: "Banana Chips", category: "snacks", price: 430, image: "assets/banana-chips.svg", alt: "Banana chips" }
  ];
  const money = value => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const read = (key, fallback) => {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
    catch (error) { console.error(`Unable to read ${key} from local storage.`, error); return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (error) { console.error(`Unable to save ${key} to local storage.`, error); toast("Your browser could not save this change. Please check available storage."); return false; }
  };
  let products = seedProducts.map(product => ({ ...product, stock: 0, pack_sizes: ["0.25", "0.5", "1"], is_available: false }));
  let cart = read(STORAGE.cart, []);
  let user = null;
  let isOwner = false;
  let reviews = [];
  let countries = [];
  let authOptions = { google_client_id: "", google_enabled: false, phone_otp_enabled: false, email_verification_enabled: false };
  let backendReady = false;
  let razorpayKeyId = String(config.RAZORPAY_KEY_ID || "");
  let shippingQuote = null;
  let quoteRequestId = 0;
  let quoteTimer = null;
  let resumeCheckoutAfterAuth = false;
  let activeCategory = "all";
  let activeDashboard = "orders";
  let deferredInstallPrompt = null;
  let googleSdkPromise = null;
  const root = document.getElementById("modal-root");
  const productGrid = document.getElementById("product-grid");

  function toast(message) {
    const region = document.getElementById("toast-region");
    const item = document.createElement("div");
    item.className = "toast";
    item.textContent = message;
    region.appendChild(item);
    window.setTimeout(() => item.remove(), 3500);
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }
  function getProduct(id) { return products.find(product => product.id === id); }
  function saveCart() { write(STORAGE.cart, cart); updateCartCount(); }
  function updateCartCount() { document.querySelectorAll(".cart-count").forEach(count => { count.textContent = cart.reduce((total, item) => total + item.qty, 0); }); }
  function productPrice(product, weight) { return Math.round(product.price * weight * 100) / 100; }
  function packLabel(weight) { return Number(weight) === 1 ? "1 kg" : `${Math.round(Number(weight) * 1000)} g`; }
  function renderProducts() {
    const query = document.getElementById("product-search").value.trim().toLowerCase();
    const filtered = products.filter(product => (activeCategory === "all" || product.category === activeCategory) && `${product.name} ${product.description || ""}`.toLowerCase().includes(query));
    productGrid.innerHTML = filtered.length ? filtered.map(product => `
      <article class="product-card">
        ${(() => {
          const packs = Array.isArray(product.pack_sizes) ? product.pack_sizes : [];
          const selectedPack = packs.includes("0.5") ? "0.5" : packs[0];
          return `
        <div class="product-image-wrap">
          <img class="product-image" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.alt || product.name)}" loading="lazy">
          <span class="product-badge">${product.is_available !== false && Number(product.stock || 0) > 0 ? (product.category === "sweets" ? "Sweet" : "Karam") : "Out of stock"}</span>
          <button class="quick-add" type="button" data-add="${escapeHtml(product.id)}" aria-label="Add ${escapeHtml(product.name)} to your bag">＋</button>
        </div>
        <div class="product-copy"><p class="product-category">${product.category === "sweets" ? "Indian sweet" : "Karam snack"}</p><h3>${escapeHtml(product.name)}</h3>
          ${product.description ? `<p class="product-description">${escapeHtml(product.description)}</p>` : ""}
          <div class="product-review-summary">${Number(product.review_count) > 0 ? `<span class="review-stars" aria-label="${Number(product.average_rating).toFixed(1)} out of 5 stars">${"★".repeat(Math.max(1, Math.min(5, Math.round(Number(product.average_rating)))))}</span><span>${Number(product.average_rating).toFixed(1)} · ${Number(product.review_count)} ${Number(product.review_count) === 1 ? "verified review" : "verified reviews"}</span>` : `<button class="product-review-link" type="button" data-review-product="${escapeHtml(product.id)}">Be the first to review this product</button>`}</div>
          <div class="product-bottom"><span>${money(product.price)} <small>/ kg</small></span><small>${product.is_available !== false && Number(product.stock || 0) > 0 ? `${Number(product.stock).toFixed(2)} kg available` : "Out of stock"}</small></div>
          <div class="product-pack-row"><label>Pack size <select data-pack="${escapeHtml(product.id)}" aria-label="Choose pack size for ${escapeHtml(product.name)}">${packs.map(pack => `<option value="${escapeHtml(pack)}" ${pack === selectedPack ? "selected" : ""}>${packLabel(pack)}</option>`).join("")}</select></label><span data-pack-price="${escapeHtml(product.id)}">${selectedPack ? money(productPrice(product, Number(selectedPack))) : "Unavailable"}</span></div>
        </div>`;
        })()}
      </article>`).join("") : `<div class="empty-products">Nothing found just yet. Try another search or category.</div>`;
  }
  function renderReviews() {
    document.getElementById("review-grid").innerHTML = reviews.length ? reviews.slice(0, 6).map(review => `
      <article class="review-card"><div class="review-stars" aria-label="${Number(review.stars)} out of 5 stars">${"★".repeat(Number(review.stars))}</div>
      <blockquote>“${escapeHtml(review.text)}”</blockquote><div class="review-author"><strong>${escapeHtml(review.product_name)}</strong><span>Verified purchase</span></div></article>`).join("") : `<p class="empty-products">No verified product reviews yet.</p>`;
  }
  function addToCart(id, weight = 0.5) {
    const product = getProduct(id);
    if (!product) { toast("That treat is not available right now."); return; }
    if (product.is_available === false || !(product.pack_sizes || []).some(size => Number(size) === Number(weight))) { toast("That product or pack size is not currently available."); return; }
    if (Number(product.stock || 0) < weight) { toast("Available inventory is not confirmed for that pack size yet."); return; }
    const existing = cart.find(item => item.id === id && item.weight === weight);
    if (existing) existing.qty += 1;
    else cart.push({ id, weight, qty: 1 });
    saveCart();
    toast(`${product.name} added to your bag.`);
  }
  function cartTotals() {
    const subtotal = cart.reduce((total, item) => {
      const product = getProduct(item.id);
      return total + (product ? productPrice(product, item.weight) * item.qty : 0);
    }, 0);
    return { subtotal, delivery: null, total: null };
  }
  function openModal(content, drawer = false) {
    closeModal();
    root.innerHTML = `<div class="modal-backdrop${drawer ? "" : " centered"}" data-backdrop><section class="${drawer ? "drawer" : "modal-panel"}" role="dialog" aria-modal="true" aria-label="${escapeHtml(content.title)}">
      <div class="modal-header"><h2>${escapeHtml(content.title)}</h2><button class="modal-close" type="button" data-close aria-label="Close">×</button></div>${content.body}</section></div>`;
    root.querySelector("[data-close]").addEventListener("click", closeModal);
    root.querySelector("[data-backdrop]").addEventListener("click", event => { if (event.target.hasAttribute("data-backdrop")) closeModal(); });
    root.querySelector(".modal-close").focus();
  }
  function closeModal() { root.innerHTML = ""; }
  function renderCart() {
    if (!cart.length) {
      openModal({ title: "Your little bag", body: `<div class="cart-empty"><span>♡</span><h3>A little room for something lovely.</h3><p>Your bag is waiting for its first treat.</p><button class="button button-gold" data-continue>Find your favourite <span>→</span></button></div>` }, true);
      root.querySelector("[data-continue]").addEventListener("click", () => { closeModal(); document.getElementById("shop").scrollIntoView({ behavior: "smooth" }); });
      return;
    }
    const totals = cartTotals();
    const rows = cart.map(item => {
      const product = getProduct(item.id);
      if (!product) return "";
      return `<article class="cart-item"><img src="${escapeHtml(product.image)}" alt=""><div><h3>${escapeHtml(product.name)}</h3><p>${item.weight} kg · ${money(product.price)}/kg</p>
        <div class="quantity-control"><button type="button" data-qty="-1" data-id="${escapeHtml(item.id)}" data-weight="${item.weight}" aria-label="Remove one">−</button><span>${item.qty}</span><button type="button" data-qty="1" data-id="${escapeHtml(item.id)}" data-weight="${item.weight}" aria-label="Add one">＋</button></div></div>
        <span class="cart-item-price">${money(productPrice(product, item.weight) * item.qty)}</span></article>`;
    }).join("");
    openModal({ title: "Your little bag", body: `<div class="modal-body">${rows}<div class="cart-summary">
      <div class="summary-row"><span>Subtotal</span><span>${money(totals.subtotal)}</span></div>
      <div class="summary-row"><span>Shipping</span><span>Calculated for your destination</span></div>
      <button class="button button-gold" data-checkout>Continue to delivery details <span>→</span></button>
      <p class="free-delivery-note">Shipping and availability are confirmed by the store before an order can be placed.</p></div></div>` }, true);
    root.querySelectorAll("[data-qty]").forEach(button => button.addEventListener("click", () => {
      const item = cart.find(entry => entry.id === button.dataset.id && entry.weight === Number(button.dataset.weight));
      if (!item) return;
      item.qty += Number(button.dataset.qty);
      cart = cart.filter(entry => entry.qty > 0);
      saveCart();
      renderCart();
    }));
    root.querySelector("[data-checkout]").addEventListener("click", openCheckout);
  }
  function renderCheckoutSummary(quote = null) {
    const totals = cartTotals();
    return `<div class="checkout-summary"><h3>Your treats</h3>${cart.map(item => {
      const product = getProduct(item.id);
      return product ? `<div class="summary-row"><span>${escapeHtml(product.name)} · ${item.weight} kg × ${item.qty}</span><span>${money(productPrice(product, item.weight) * item.qty)}</span></div>` : "";
    }).join("")}<div class="summary-row"><span>Subtotal</span><span>${money(quote ? quote.subtotal : totals.subtotal)}</span></div>
      <div class="summary-row"><span>Shipping</span><span>${quote ? money(quote.shipping) : "Awaiting destination quote"}</span></div>
      <div class="summary-row total"><span>Total</span><span>${quote ? money(quote.total) : "Not calculated"}</span></div></div>`;
  }
  async function apiRequest(path, options = {}) {
    const base = String(config.API_BASE_URL || "").replace(/\/$/, "");
    const csrfCookie = document.cookie.split("; ").find(cookie => cookie.startsWith("csrftoken="));
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (csrfCookie) headers["X-CSRFToken"] = decodeURIComponent(csrfCookie.slice("csrftoken=".length));
    const response = await fetch(`${base}${path}`, { credentials: "same-origin", ...options, headers });
    let payload = {};
    if (response.status !== 204) {
      try {
        payload = await response.json();
      } catch (error) {
        if (response.ok) throw new Error("The store returned an invalid response.");
      }
    }
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}). Please try again.`);
    return payload;
  }
  async function loadStoreData() {
    const data = await apiRequest("/api/bootstrap/");
    if (!Array.isArray(data.products) || !Array.isArray(data.countries) || !Array.isArray(data.reviews)) {
      throw new Error("The store returned incomplete catalog data.");
    }
    products = data.products.map(product => ({ ...product, price: Number(product.price), stock: Number(product.stock || 0) }));
    countries = data.countries;
    reviews = data.reviews;
    authOptions = data.auth || authOptions;
    user = data.authenticated ? data.user : null;
    isOwner = data.is_owner === true;
    razorpayKeyId = String(data.payments?.razorpay_key_id || "");
    backendReady = true;
    renderProducts();
    renderReviews();
    updateCartCount();
    handleAuthQueryState();
  }
  function openCheckout() {
    if (!cart.length) { toast("Add a treat to your bag first."); return; }
    if (!backendReady) {
      openModal({ title: "Secure checkout unavailable", body: `<div class="modal-body"><p class="form-footnote">The store cannot confirm shipping, inventory, or orders until its Django service is online. Your bag is still saved in this browser.</p><button class="button button-outline" data-close-checkout>Keep shopping</button></div>` });
      root.querySelector("[data-close-checkout]").addEventListener("click", closeModal);
      return;
    }
    if (!user) {
      resumeCheckoutAfterAuth = true;
      openModal({ title: "Sign in to continue", body: `<div class="modal-body"><p class="form-footnote">Sign in or create an account to save your address and follow this order across devices.</p><button class="button button-gold" data-sign-in>Sign in / create account <span>→</span></button></div>` });
      root.querySelector("[data-sign-in]").addEventListener("click", () => openAccount("login"));
      return;
    }
    shippingQuote = null;
    const countryOptions = countries.map(country => `<option value="${escapeHtml(country.code)}">${escapeHtml(country.name)}</option>`).join("");
    const address = user.default_address || {};
    const body = `<div class="modal-body"><div id="checkout-summary">${renderCheckoutSummary()}</div><form id="checkout-form">
      <div class="form-grid">
        <div class="form-field"><label for="checkout-name">Recipient name</label><input id="checkout-name" name="name" autocomplete="name" required value="${escapeHtml(address.name || user.name || "")}"></div>
        <div class="form-field"><label for="checkout-phone">International phone number</label><input id="checkout-phone" name="phone" type="tel" autocomplete="tel" required placeholder="+1 555 123 4567" value="${escapeHtml(address.phone || user.phone || "")}"></div>
        <div class="form-field full"><label for="checkout-address">Street address</label><input id="checkout-address" name="address" autocomplete="address-line1" required value="${escapeHtml(address.address || "")}"></div>
        <div class="form-field full"><label for="checkout-address2">Apartment, suite, etc. (optional)</label><input id="checkout-address2" name="address2" autocomplete="address-line2" value="${escapeHtml(address.address2 || "")}"></div>
        <div class="form-field full"><label for="checkout-country">Country / region</label><select id="checkout-country" name="country_code" autocomplete="country" required><option value="">Choose a country</option>${countryOptions}</select></div>
        <div class="form-field"><label for="checkout-state">State / province / region</label><div id="state-control"><input id="checkout-state" name="state" autocomplete="address-level1" required value="${escapeHtml(address.state || "")}"></div></div>
        <div class="form-field"><label for="checkout-city">City</label><input id="checkout-city" name="city" autocomplete="address-level2" required value="${escapeHtml(address.city || "")}"></div>
        <div class="form-field"><label for="checkout-postal">Postal code</label><input id="checkout-postal" name="postal_code" autocomplete="postal-code" required value="${escapeHtml(address.postal_code || "")}"></div>
      </div>
      <div class="shipping-availability" role="status" aria-live="polite" data-shipping-status>Select your destination to check configured shipping and rates.</div>
      <fieldset class="payment-options" disabled><legend>Available payment methods</legend>
        <label class="payment-option"><input type="radio" name="payment_method" value="cod" disabled> Cash on delivery</label>
        <label class="payment-option"><input type="radio" name="payment_method" value="razorpay" disabled> Pay online with Razorpay</label>
      </fieldset>
      <button class="button button-gold form-submit" type="submit" disabled data-place-order>Place order <span>→</span></button>
      <p class="form-footnote">Shipping, stock and final totals are checked by the store before your order is accepted.</p>
    </form></div>`;
    openModal({ title: "Made for you", body }, false);
    const form = root.querySelector("#checkout-form");
    form.addEventListener("submit", submitOrder);
    form.querySelector("#checkout-country").value = address.country_code || "";
    form.querySelector("#checkout-country").addEventListener("change", async event => {
      await loadStates(event.target.value, form, "");
      scheduleShippingQuote(form);
    });
    const handleAddressInput = event => {
      if (event.target.name && event.target.name !== "payment_method") scheduleShippingQuote(form);
    };
    form.addEventListener("input", handleAddressInput);
    form.addEventListener("change", handleAddressInput);
    if (address.country_code) {
      loadStates(address.country_code, form, address.state || "").then(() => scheduleShippingQuote(form));
    }
  }
  async function submitOrder(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    if (!shippingQuote?.available || !shippingQuote.payment_methods) {
      toast("The store has not confirmed delivery and shipping for this destination.");
      return;
    }
    const formData = new FormData(form);
    const payment = formData.get("payment_method");
    if (!shippingQuote.payment_methods[payment]) {
      toast("That payment method is not enabled for this delivery zone.");
      return;
    }
    const formValues = Object.fromEntries(formData.entries());
    const shippingAddress = {
      name: formValues.name,
      phone: formValues.phone,
      address: formValues.address,
      address2: formValues.address2,
      country_code: formValues.country_code,
      state: formValues.state,
      city: formValues.city,
      postal_code: formValues.postal_code
    };
    const payload = {
      shipping_address: shippingAddress,
      items: cart.map(item => ({ product_id: item.id, weight_kg: item.weight, quantity: item.qty })),
      payment_method: payment,
      currency: "INR"
    };
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = "Placing your order…";
    let order = null;
    try {
      const apiResult = await apiRequest("/api/orders/", { method: "POST", body: JSON.stringify(payload) });
      order = apiResult.order;
      if (!order?.id) throw new Error("The store did not return a confirmed order reference.");
      if (payment === "razorpay") {
        const paymentCreated = apiResult.razorpay_order;
        if (!paymentCreated?.id || !razorpayKeyId) throw new Error("The server did not provide an eligible online payment order.");
        await openRazorpay(order, paymentCreated);
        return;
      }
      cart = [];
      saveCart();
      showOrderConfirmation(order);
    } catch (error) {
      console.error("Order submission failed.", error);
      toast(error.message || "We could not place the order. Please try again.");
      if (payment === "razorpay" && order?.id) {
        try {
          await apiRequest("/api/payments/cancel/", { method: "POST", body: JSON.stringify({ order_id: order.id }) });
        } catch (cancelError) {
          console.error("Could not release the reserved inventory for the cancelled payment.", cancelError);
        }
      }
      button.disabled = false;
      button.innerHTML = "Try order again <span>→</span>";
    }
  }
  async function loadStates(countryCode, form, selectedState) {
    const control = form.querySelector("#state-control");
    control.innerHTML = `<input id="checkout-state" name="state" autocomplete="address-level1" required value="${escapeHtml(selectedState)}">`;
    if (!countryCode) return;
    try {
      const result = await apiRequest(`/api/locations/states/?country_code=${encodeURIComponent(countryCode)}`);
      if (!form.isConnected || form.querySelector("#checkout-country").value !== countryCode) return;
      if (!result.states?.length) return;
      control.innerHTML = `<select id="checkout-state" name="state" autocomplete="address-level1" required><option value="">Choose a state / region</option>${result.states.map(state => `<option value="${escapeHtml(state.name)}">${escapeHtml(state.name)}</option>`).join("")}</select>`;
      control.querySelector("select").value = selectedState || "";
    } catch (error) {
      console.error("Could not load country regions.", error);
      control.innerHTML = `<input id="checkout-state" name="state" autocomplete="address-level1" required value="${escapeHtml(selectedState)}" placeholder="State / province / region">`;
    }
  }
  function scheduleShippingQuote(form) {
    quoteRequestId += 1;
    shippingQuote = null;
    const status = form.querySelector("[data-shipping-status]");
    const button = form.querySelector("[data-place-order]");
    const methodFieldset = form.querySelector(".payment-options");
    if (!form.isConnected || !status || !button || !methodFieldset) return;
    status.textContent = "Destination details changed. Rechecking delivery, stock, and rates…";
    button.disabled = true;
    button.textContent = "Checking delivery…";
    methodFieldset.disabled = true;
    form.querySelectorAll('input[name="payment_method"]').forEach(input => {
      input.checked = false;
      input.disabled = true;
    });
    window.clearTimeout(quoteTimer);
    quoteTimer = window.setTimeout(() => requestShippingQuote(form), 300);
  }
  async function requestShippingQuote(form) {
    if (!form.isConnected) return;
    const requestId = ++quoteRequestId;
    const fields = Object.fromEntries(new FormData(form).entries());
    const status = form.querySelector("[data-shipping-status]");
    const button = form.querySelector("[data-place-order]");
    const methodFieldset = form.querySelector(".payment-options");
    const inputs = form.querySelectorAll('input[name="payment_method"]');
    shippingQuote = null;
    button.disabled = true;
    button.textContent = "Checking delivery…";
    methodFieldset.disabled = true;
    inputs.forEach(input => { input.checked = false; input.disabled = true; });
    root.querySelector("#checkout-summary").innerHTML = renderCheckoutSummary();
    if (!fields.country_code || !fields.state || !fields.city || !fields.postal_code || !fields.address) {
      status.textContent = "Enter your country, state or province, city, postal code, and street address to check delivery.";
      button.textContent = "Place order";
      return;
    }
    status.textContent = "Checking configured delivery coverage, stock, and shipping rate…";
    try {
      const result = await apiRequest("/api/shipping/quote/", {
        method: "POST",
        body: JSON.stringify({
          country_code: fields.country_code,
          shipping_address: {
            address: fields.address,
            state: fields.state,
            city: fields.city,
            postal_code: fields.postal_code
          },
          items: cart.map(item => ({ product_id: item.id, weight_kg: item.weight, quantity: item.qty }))
        })
      });
      if (requestId !== quoteRequestId || !form.isConnected) return;
      if (!result.available) {
        status.textContent = result.reason || "Delivery is not available for this destination.";
        button.textContent = "Delivery unavailable";
        return;
      }
      shippingQuote = result;
      status.textContent = result.message || `Delivery is configured for ${result.zone}.`;
      const availableInputs = [...inputs];
      availableInputs.forEach(input => {
        const available = Boolean(result.payment_methods?.[input.value]);
        input.disabled = !available;
        if (input.value === "cod" && available) input.checked = true;
      });
      if (!availableInputs.some(input => input.checked && !input.disabled)) {
        const firstAvailable = availableInputs.find(input => !input.disabled);
        if (firstAvailable) firstAvailable.checked = true;
      }
      const canPlace = availableInputs.some(input => !input.disabled);
      methodFieldset.disabled = !canPlace;
      button.disabled = !canPlace;
      button.textContent = canPlace ? `Place order · ${money(result.total)}` : "No enabled payment method";
      root.querySelector("#checkout-summary").innerHTML = renderCheckoutSummary(result);
    } catch (error) {
      if (requestId !== quoteRequestId || !form.isConnected) return;
      console.error("Shipping quote could not be verified.", error);
      status.textContent = `Shipping could not be verified. Checkout is unavailable. ${error.message}`;
      button.textContent = "Delivery unavailable";
    }
  }
  function openRazorpay(order, payment) {
    if (!window.Razorpay) {
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => {
          if (!window.Razorpay) { reject(new Error("Razorpay could not be loaded. Please try again later.")); return; }
          resolve(launchRazorpay(order, payment));
        };
        script.onerror = () => reject(new Error("Unable to load Razorpay checkout. Please try again later."));
        document.head.appendChild(script);
      });
    }
    return launchRazorpay(order, payment);
  }
  function launchRazorpay(order, payment) {
    return new Promise((resolve, reject) => {
      const checkout = new window.Razorpay({
        key: razorpayKeyId,
        amount: payment.amount,
        currency: payment.currency || "INR",
        name: "Selvi Sweets",
        description: `Order ${order.id}`,
        order_id: payment.id,
        prefill: { name: order.shipping_address.name, contact: order.shipping_address.phone },
        handler: async result => {
          try {
            const verified = await apiRequest("/api/payments/verify/", { method: "POST", body: JSON.stringify({ ...result, order_id: order.id }) });
            if (!verified.verified || verified.order?.payment_status !== "paid") throw new Error("Payment verification was not confirmed by the server.");
            cart = [];
            saveCart();
            showOrderConfirmation(verified.order);
            resolve();
          } catch (error) { reject(error); }
        },
        modal: { ondismiss: () => reject(new Error("Payment was cancelled. Your bag is still saved.")) },
        theme: { color: "#5a1722" }
      });
      checkout.open();
    });
  }
  function showOrderConfirmation(order) {
    const recipient = order.shipping_address?.name || user?.name || "sweet friend";
    const paymentMessage = order.payment_method === "cod"
      ? `Due on delivery: ${money(order.total)}`
      : `Payment status: ${escapeHtml(order.payment_status || "pending")}`;
    openModal({ title: "A little joy is on its way", body: `<div class="modal-body"><div class="cart-empty"><span>♥</span><h3>Thank you, ${escapeHtml(recipient)}.</h3><p>Your order <strong>${escapeHtml(order.id)}</strong> has been ${escapeHtml(order.status)}.</p><p>Shipping: ${money(order.shipping)} · ${paymentMessage}</p><button class="button button-gold" data-track-order="${escapeHtml(order.id)}">Track your order <span>→</span></button></div></div>` });
    root.querySelector("[data-track-order]").addEventListener("click", () => showTracking(order.id));
  }
  function openAccount(tab = "login", resetDetails = null) {
    if (user && isOwner && tab !== "owner") {
      openModal({ title: "Selvi Sweets owner access", body: `<div class="modal-body"><p>Signed in as authorised owner <strong>${escapeHtml(user.email)}</strong>.</p><button class="button button-gold form-submit" type="button" data-open-owner-dashboard>Open owner dashboard <span>→</span></button><button class="auth-link account-signout" type="button" data-account-signout>Sign out</button></div>` });
      root.querySelector("[data-open-owner-dashboard]").addEventListener("click", () => renderDashboard());
      root.querySelector("[data-account-signout]").addEventListener("click", () => signOut());
      return;
    }
    if (user && !["owner", "reset"].includes(tab)) {
      openModal({ title: `Your Selvi Sweets account`, body: `<div class="modal-body" id="account-body"></div>` });
      renderCustomerAccount("profile");
      return;
    }
    const tabs = [
      ["login", "Email sign in"],
      ["register", "Create account"],
      ["phone", "Mobile OTP"],
      ["owner", "Owner"]
    ].map(([id, label]) => `<button type="button" class="modal-tab ${tab === id ? "active" : ""}" data-auth-tab="${id}">${label}</button>`).join("");
    const heading = tab === "owner" ? "Owner sign in" : tab === "register" ? "Join Selvi Sweets" : "Welcome, sweet friend";
    openModal({ title: heading, body: `<div class="modal-tabs">${tabs}</div><div class="modal-body" id="auth-body"></div>` });
    renderAuth(tab, resetDetails);
    root.querySelectorAll("[data-auth-tab]").forEach(button => button.addEventListener("click", () => openAccount(button.dataset.authTab)));
  }
  async function completeSignIn(result) {
    if (!result.authenticated || !result.user) throw new Error("The server did not establish an account session.");
    user = result.user;
    isOwner = result.is_owner === true;
    closeModal();
    toast(`Welcome${user.name ? `, ${user.name}` : ""}!`);
    if (isOwner) {
      await renderDashboard();
    } else if (resumeCheckoutAfterAuth) {
      resumeCheckoutAfterAuth = false;
      openCheckout();
    }
  }
  async function signOut(then = "close") {
    try {
      await apiRequest("/api/auth/logout/", { method: "POST", body: "{}" });
      user = null;
      isOwner = false;
      if (then === "owner") openAccount("owner");
      else if (then === "login") openAccount("login");
      else closeModal();
      toast("You are signed out.");
    } catch (error) {
      console.error("Sign-out request failed.", error);
      toast(error.message || "We could not sign you out. Please try again.");
    }
  }
  function googleButtonMarkup() {
    if (!authOptions.google_enabled || !authOptions.google_client_id) {
      return `<button class="button button-outline form-submit" type="button" disabled>Continue with Google · setup required</button><p class="auth-setup-note">Google sign-in requires a Google OAuth Web client ID configured for this site.</p>`;
    }
    return `<div class="google-signin-wrap"><div id="google-signin"></div></div><p class="auth-setup-note" data-google-status></p>`;
  }
  function loadGoogleIdentityScript() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!googleSdkPromise) {
      googleSdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = () => window.google?.accounts?.id ? resolve() : reject(new Error("Google sign-in did not load."));
        script.onerror = () => reject(new Error("Google sign-in could not be loaded."));
        document.head.appendChild(script);
      });
    }
    return googleSdkPromise;
  }
  async function mountGoogleButton(target) {
    const container = target.querySelector("#google-signin");
    if (!container) return;
    const status = target.querySelector("[data-google-status]");
    try {
      await loadGoogleIdentityScript();
      if (!container.isConnected) return;
      window.google.accounts.id.initialize({
        client_id: authOptions.google_client_id,
        callback: async response => {
          try {
            const result = await apiRequest("/api/auth/google/", {
              method: "POST",
              body: JSON.stringify({ credential: response.credential })
            });
            await completeSignIn(result);
          } catch (error) {
            console.error("Google sign-in failed.", error);
            if (status?.isConnected) status.textContent = error.message || "Google sign-in could not be completed.";
          }
        }
      });
      window.google.accounts.id.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: Math.min(380, Math.max(260, Math.floor(container.clientWidth || 320)))
      });
    } catch (error) {
      console.error("Google Identity Services could not be initialized.", error);
      if (status) status.textContent = `${error.message} Check the Google OAuth client configuration.`;
    }
  }
  function passwordFieldMarkup(id, label, name, autocomplete, required = true) {
    return `<div class="form-field"><label for="${id}">${label}</label><div class="password-control"><input id="${id}" name="${name}" type="password" autocomplete="${autocomplete}" ${required ? "required" : ""}><button class="password-toggle" type="button" data-toggle-password="${id}" aria-label="Show ${label.toLowerCase()}">Show</button></div></div>`;
  }
  function bindPasswordToggles(target) {
    target.querySelectorAll("[data-toggle-password]").forEach(button => button.addEventListener("click", () => {
      const input = target.querySelector(`#${button.dataset.togglePassword}`);
      const visible = input.type === "password";
      input.type = visible ? "text" : "password";
      button.textContent = visible ? "Hide" : "Show";
      button.setAttribute("aria-label", `${visible ? "Hide" : "Show"} ${input.labels?.[0]?.textContent.toLowerCase() || "password"}`);
    }));
  }
  function renderAuth(tab, resetDetails = null) {
    const target = root.querySelector("#auth-body");
    if (tab === "owner" && isOwner) {
      renderDashboard();
      return;
    }
    if (tab === "owner" && user) {
      target.innerHTML = `<p class="auth-feedback">Sign out of your customer account before using owner sign-in.</p><button class="button button-outline form-submit" type="button" data-owner-signout>Sign out and continue</button>`;
      target.querySelector("[data-owner-signout]").addEventListener("click", () => signOut("owner"));
      return;
    }
    if (tab === "login" || tab === "register") {
      const registering = tab === "register";
      const emailReady = authOptions.email_verification_enabled;
      target.innerHTML = `<div class="auth-provider"><span class="auth-divider">Secure sign in with Google</span>${googleButtonMarkup()}</div>
        <div class="auth-divider">or continue with email</div>
        <form id="auth-form">
          ${registering ? `<div class="form-field"><label for="auth-name">Full name</label><input id="auth-name" name="name" autocomplete="name" maxlength="160" required></div>` : ""}
          <div class="form-field"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" autocomplete="email" maxlength="254" required></div>
          ${registering ? `<div class="form-field"><label for="auth-phone">Mobile number (include country code)</label><input id="auth-phone" name="phone" type="tel" autocomplete="tel" placeholder="+14155552671" pattern="\\+[1-9][0-9]{7,14}" required><small class="field-hint">Use international format. Phone verification can be completed in your account.</small></div>` : ""}
          ${passwordFieldMarkup("auth-password", registering ? "Password (at least 10 characters)" : "Password", "password", registering ? "new-password" : "current-password")}
          ${registering ? passwordFieldMarkup("auth-confirm-password", "Confirm password", "confirm_password", "new-password") : ""}
          ${registering && !emailReady ? `<p class="auth-setup-note">Account creation is unavailable until email delivery is configured. Add SMTP settings to the server.</p>` : ""}
          <button class="button button-gold form-submit" type="submit" ${registering && !emailReady ? "disabled" : ""}>${registering ? "Create account" : "Sign in"} <span>→</span></button>
          ${!registering ? `<button class="auth-link" type="button" data-forgot-password>Forgot password?</button>` : ""}
          <p class="form-footnote">${registering ? "We’ll email a verification link before your account can sign in." : "Your password is checked by Selvi Sweets securely over the Django session."} Production deployments must use HTTPS.</p>
        </form>`;
      bindPasswordToggles(target);
      mountGoogleButton(target);
      target.querySelector("#auth-form").addEventListener("submit", async event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget).entries());
        if (registering && data.password !== data.confirm_password) {
          toast("The passwords do not match.");
          return;
        }
        try {
          const result = await apiRequest(registering ? "/api/auth/register/" : "/api/auth/login/", {
            method: "POST",
            body: JSON.stringify(data)
          });
          if (registering) {
            target.innerHTML = `<div class="auth-success"><h3>Verify your email</h3><p>${escapeHtml(result.message || "Check your inbox for the verification link.")}</p><p class="form-footnote">${location.hostname === "127.0.0.1" || location.hostname === "localhost" ? "In local development, the verification email is printed in the Django terminal." : "Open the verification link in your email to activate your account."}</p><button class="auth-link" type="button" data-resend-verification>Resend verification email</button></div>`;
            target.querySelector("[data-resend-verification]").addEventListener("click", async () => {
              try {
                const resend = await apiRequest("/api/auth/email/resend-verification/", { method: "POST", body: JSON.stringify({ email: data.email }) });
                toast(resend.message);
              } catch (error) { toast(error.message); }
            });
            return;
          }
          await completeSignIn(result);
        } catch (error) {
          console.error("Account request failed.", error);
          toast(error.message || "We could not complete that request. Please try again.");
        }
      });
      target.querySelector("[data-forgot-password]")?.addEventListener("click", () => openAccount("forgot"));
      return;
    }
    if (tab === "phone") {
      const enabled = authOptions.phone_otp_enabled;
      target.innerHTML = `<p class="form-footnote">Sign in using a phone number that has already been verified on your customer account.</p>
        ${enabled ? "" : `<p class="auth-setup-note">Phone OTP is unavailable until Twilio Verify Account SID, Auth Token, and Service SID are configured.</p>`}
        <form id="phone-login-form"><div class="form-field"><label for="otp-phone">Mobile number</label><input id="otp-phone" name="phone" type="tel" autocomplete="tel" placeholder="+14155552671" pattern="\\+[1-9][0-9]{7,14}" required></div>
        <button class="button button-outline form-submit" type="button" data-send-login-otp ${enabled ? "" : "disabled"}>Send one-time code</button>
        <div class="form-field otp-code-field" hidden><label for="otp-code">Verification code</label><input id="otp-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,10}" maxlength="10"></div>
        <button class="button button-gold form-submit" type="submit" data-verify-login-otp hidden>Verify and sign in <span>→</span></button><p class="auth-feedback" data-phone-feedback aria-live="polite"></p></form>`;
      const form = target.querySelector("#phone-login-form");
      const feedback = target.querySelector("[data-phone-feedback]");
      const sendButton = form.querySelector("[data-send-login-otp]");
      sendButton.addEventListener("click", async () => {
        const phone = form.elements.phone.value.trim();
        if (!form.elements.phone.reportValidity()) return;
        sendButton.disabled = true;
        try {
          const result = await apiRequest("/api/auth/phone/send/", { method: "POST", body: JSON.stringify({ phone, purpose: "login" }) });
          feedback.textContent = result.message;
          form.querySelector(".otp-code-field").hidden = false;
          form.querySelector("[data-verify-login-otp]").hidden = false;
        } catch (error) {
          feedback.textContent = error.message;
          sendButton.disabled = false;
        }
      });
      form.addEventListener("submit", async event => {
        event.preventDefault();
        try {
          const result = await apiRequest("/api/auth/phone/verify/", {
            method: "POST",
            body: JSON.stringify({ phone: form.elements.phone.value.trim(), code: form.elements.code.value.trim(), purpose: "login" })
          });
          await completeSignIn(result);
        } catch (error) {
          feedback.textContent = error.message;
        }
      });
      return;
    }
    if (tab === "owner") {
      target.innerHTML = `<p class="form-footnote">This sign-in is reserved for authorised Selvi Sweets staff. Customer accounts cannot access owner tools.</p>
        <form id="owner-login-form"><div class="form-field"><label for="owner-email">Owner email</label><input id="owner-email" name="email" type="email" autocomplete="username" required></div>
        ${passwordFieldMarkup("owner-password", "Password", "password", "current-password")}
        <button class="button button-gold form-submit" type="submit">Owner sign in <span>→</span></button></form>`;
      bindPasswordToggles(target);
      target.querySelector("#owner-login-form").addEventListener("submit", async event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget).entries());
        try {
          const result = await apiRequest("/api/auth/owner-login/", { method: "POST", body: JSON.stringify(data) });
          if (!result.is_owner) throw new Error("This account is not authorised for owner tools.");
          await completeSignIn(result);
        } catch (error) {
          toast(error.message);
        }
      });
      return;
    }
    if (tab === "forgot") {
      target.innerHTML = `<p class="form-footnote">Enter your account email. If an active customer account matches, we’ll send password reset instructions.</p>
        ${authOptions.email_verification_enabled ? "" : `<p class="auth-setup-note">Password recovery requires working SMTP email settings on the server.</p>`}
        <form id="password-reset-request-form"><div class="form-field"><label for="reset-email">Email address</label><input id="reset-email" name="email" type="email" autocomplete="email" required></div>
        <button class="button button-gold form-submit" type="submit" ${authOptions.email_verification_enabled ? "" : "disabled"}>Send reset link <span>→</span></button>
        <button class="auth-link" type="button" data-back-login>Return to sign in</button></form>`;
      target.querySelector("#password-reset-request-form").addEventListener("submit", async event => {
        event.preventDefault();
        try {
          const result = await apiRequest("/api/auth/password-reset/", { method: "POST", body: JSON.stringify({ email: new FormData(event.currentTarget).get("email") }) });
          target.innerHTML = `<p class="auth-success">${escapeHtml(result.message)}</p><button class="auth-link" type="button" data-back-login>Return to sign in</button>`;
          target.querySelector("[data-back-login]").addEventListener("click", () => openAccount("login"));
        } catch (error) { toast(error.message); }
      });
      target.querySelector("[data-back-login]").addEventListener("click", () => openAccount("login"));
      return;
    }
    if (tab === "reset" && resetDetails) {
      target.innerHTML = `<p class="form-footnote">Choose a new password for your account.</p><form id="password-reset-confirm-form">
        ${passwordFieldMarkup("reset-new-password", "New password", "password", "new-password")}
        ${passwordFieldMarkup("reset-confirm-password", "Confirm new password", "confirm_password", "new-password")}
        <button class="button button-gold form-submit" type="submit">Update password <span>→</span></button></form>`;
      bindPasswordToggles(target);
      target.querySelector("#password-reset-confirm-form").addEventListener("submit", async event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget).entries());
        try {
          const result = await apiRequest("/api/auth/password-reset/confirm/", {
            method: "POST",
            body: JSON.stringify({ ...data, uid: resetDetails.uid, token: resetDetails.token })
          });
          if (!result.password_reset) throw new Error("The password was not updated.");
          toast(result.message);
          user = null;
          isOwner = false;
          openAccount("login");
        } catch (error) { toast(error.message); }
      });
    }
  }
  function renderCustomerAccount(section = "profile") {
    const target = root.querySelector("#account-body");
    if (!target) return;
    target.innerHTML = `<div class="account-overview"><p>Signed in as <strong>${escapeHtml(user.email || user.name)}</strong></p><div class="account-verification"><span>${user.email_verified ? "Email verified" : "Email verification pending"}</span><span>${user.phone_verified ? "Phone verified" : "Phone not verified"}</span></div></div>
      <nav class="account-sections" aria-label="Account sections"><button type="button" data-account-section="profile">Profile</button><button type="button" data-account-section="orders">Orders</button><button type="button" data-account-section="addresses">Addresses</button></nav>
      <div id="account-section" class="account-section" aria-live="polite"></div>
      ${isOwner ? `<button class="button button-outline form-submit" type="button" data-open-owner-dashboard>Open owner dashboard</button>` : ""}
      <button class="auth-link account-signout" type="button" data-account-signout>Sign out</button>`;
    target.querySelectorAll("[data-account-section]").forEach(button => button.addEventListener("click", () => {
      target.querySelectorAll("[data-account-section]").forEach(item => item.classList.toggle("active", item === button));
      loadCustomerSection(button.dataset.accountSection);
    }));
    target.querySelector("[data-account-section='profile']").classList.add("active");
    target.querySelector("[data-account-signout]").addEventListener("click", () => signOut());
    target.querySelector("[data-open-owner-dashboard]")?.addEventListener("click", () => renderDashboard());
    loadCustomerSection(section);
  }
  async function loadCustomerSection(section) {
    const target = root.querySelector("#account-section");
    if (!target) return;
    target.innerHTML = `<p class="form-footnote">Loading your account details…</p>`;
    try {
      if (section === "orders") {
        const result = await apiRequest("/api/orders/");
        target.innerHTML = result.orders.length ? result.orders.map(order => `<article class="account-order-card"><div><strong>Order ${escapeHtml(order.id.slice(0, 8))}</strong><span>${escapeHtml(order.status.replaceAll("_", " "))} · ${escapeHtml(order.payment_status)}</span></div><p>${escapeHtml(new Date(order.created_at).toLocaleDateString())} · ${money(order.total)}</p><p>${escapeHtml((order.items || []).map(item => item.product_name).join(", "))}</p><button class="text-link" type="button" data-account-track="${escapeHtml(order.id)}">Track order →</button></article>`).join("") : `<p class="form-footnote">Your previous and current orders will appear here.</p>`;
        target.querySelectorAll("[data-account-track]").forEach(button => button.addEventListener("click", () => showTracking(button.dataset.accountTrack)));
        return;
      }
      if (section === "addresses") {
        const result = await apiRequest("/api/account/addresses/");
        renderAccountAddresses(target, result.addresses || []);
        return;
      }
      const result = await apiRequest("/api/account/profile/");
      renderAccountProfile(target, result.user);
    } catch (error) {
      target.innerHTML = `<p class="auth-feedback">${escapeHtml(error.message)}</p>`;
    }
  }
  function renderAccountProfile(target, profile) {
    user = profile;
    target.innerHTML = `<form id="profile-form"><div class="form-field"><label for="profile-name">Full name</label><input id="profile-name" name="name" autocomplete="name" maxlength="160" value="${escapeHtml(profile.name)}" required></div>
      <div class="form-field"><label for="profile-email">Email address</label><input id="profile-email" name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHtml(profile.email)}" required></div>
      <p class="form-footnote">${profile.email_verified ? "Email address verified." : "Verify your email before signing in."} Changing your email requires verification again.</p>
      <button class="button button-gold form-submit" type="submit">Save profile</button></form>
      <section class="account-phone"><h3>Mobile verification</h3><p>${profile.phone_verified ? "Verified phone: " : "Current phone: "}<strong>${escapeHtml(profile.phone || "Not set")}</strong></p>
      <form id="account-phone-form"><div class="form-field"><label for="account-phone">Phone number in international format</label><input id="account-phone" name="phone" type="tel" autocomplete="tel" placeholder="+14155552671" pattern="\\+[1-9][0-9]{7,14}" value="${escapeHtml(profile.phone || "")}" required></div>
      <button class="button button-outline" type="button" data-send-profile-otp ${authOptions.phone_otp_enabled ? "" : "disabled"}>Send verification code</button>
      <div class="form-field otp-code-field" hidden><label for="account-phone-code">Verification code</label><input id="account-phone-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4,10}" maxlength="10"></div>
      <button class="button button-gold form-submit" type="submit" data-verify-profile-phone hidden>Verify phone</button><p class="auth-setup-note">${authOptions.phone_otp_enabled ? "" : "Phone verification requires Twilio Verify credentials on the server."}</p><p class="auth-feedback" data-account-phone-feedback aria-live="polite"></p></form></section>`;
    target.querySelector("#profile-form").addEventListener("submit", async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget).entries());
      try {
        const result = await apiRequest("/api/account/profile/", { method: "PATCH", body: JSON.stringify(data) });
        if (result.verification_required) {
          user = null;
          isOwner = false;
          closeModal();
          toast(result.message);
          return;
        }
        user = result.user;
        isOwner = result.is_owner === true;
        toast("Your profile has been updated.");
        renderCustomerAccount("profile");
      } catch (error) { toast(error.message); }
    });
    const phoneForm = target.querySelector("#account-phone-form");
    const feedback = target.querySelector("[data-account-phone-feedback]");
    const sendButton = phoneForm.querySelector("[data-send-profile-otp]");
    sendButton.addEventListener("click", async () => {
      if (!phoneForm.elements.phone.reportValidity()) return;
      sendButton.disabled = true;
      try {
        const result = await apiRequest("/api/auth/phone/send/", {
          method: "POST",
          body: JSON.stringify({ phone: phoneForm.elements.phone.value.trim(), purpose: "verify" })
        });
        feedback.textContent = result.message;
        phoneForm.querySelector(".otp-code-field").hidden = false;
        phoneForm.querySelector("[data-verify-profile-phone]").hidden = false;
      } catch (error) {
        feedback.textContent = error.message;
        sendButton.disabled = false;
      }
    });
    phoneForm.addEventListener("submit", async event => {
      event.preventDefault();
      try {
        const result = await apiRequest("/api/auth/phone/verify/", {
          method: "POST",
          body: JSON.stringify({ phone: phoneForm.elements.phone.value.trim(), code: phoneForm.elements.code.value.trim(), purpose: "verify" })
        });
        user = result.user;
        isOwner = result.is_owner === true;
        toast("Your phone number is verified.");
        renderCustomerAccount("profile");
      } catch (error) { feedback.textContent = error.message; }
    });
  }
  function renderAccountAddresses(target, addresses) {
    const countryOptions = countries.map(country => `<option value="${escapeHtml(country.code)}">${escapeHtml(country.name)}</option>`).join("");
    const addressCards = addresses.map(address => `<article class="account-address-card"><div><strong>${escapeHtml(address.name)}</strong>${address.is_default ? `<span class="address-default">Default</span>` : ""}</div><p>${escapeHtml(address.address)}${address.address2 ? `, ${escapeHtml(address.address2)}` : ""}<br>${escapeHtml(address.city)}, ${escapeHtml(address.state)} ${escapeHtml(address.postal_code)} · ${escapeHtml(address.country_code)}<br>${escapeHtml(address.phone)}</p><div class="address-actions"><button class="auth-link" type="button" data-address-edit="${address.id}">Edit</button><button class="auth-link" type="button" data-address-delete="${address.id}">Remove</button></div></article>`).join("");
    target.innerHTML = `${addressCards || `<p class="form-footnote">Add a delivery address to make checkout quicker.</p>`}
      <h3 class="account-form-heading" data-address-form-title>Add a delivery address</h3>
      <form id="account-address-form" data-address-id=""><div class="form-field"><label for="address-name">Recipient name</label><input id="address-name" name="name" autocomplete="name" required></div>
      <div class="form-field"><label for="address-phone">Phone number</label><input id="address-phone" name="phone" type="tel" autocomplete="tel" required></div>
      <div class="form-field"><label for="address-line1">Street address</label><input id="address-line1" name="address" autocomplete="address-line1" required></div>
      <div class="form-field"><label for="address-line2">Apartment, suite, etc. (optional)</label><input id="address-line2" name="address2" autocomplete="address-line2"></div>
      <div class="form-field"><label for="address-country">Country</label><select id="address-country" name="country_code" required><option value="">Choose a country</option>${countryOptions}</select></div>
      <div class="form-grid"><div class="form-field"><label for="address-state">State / province</label><input id="address-state" name="state" autocomplete="address-level1" required></div><div class="form-field"><label for="address-city">City</label><input id="address-city" name="city" autocomplete="address-level2" required></div></div>
      <div class="form-field"><label for="address-postal">Postal code</label><input id="address-postal" name="postal_code" autocomplete="postal-code" required></div>
      <label class="address-default-toggle"><input type="checkbox" name="is_default"> Set as default delivery address</label>
      <button class="button button-gold form-submit" type="submit">Save address</button><button class="auth-link" type="button" data-address-cancel hidden>Cancel editing</button></form>`;
    const form = target.querySelector("#account-address-form");
    const resetAddressForm = () => {
      form.reset();
      form.dataset.addressId = "";
      target.querySelector("[data-address-form-title]").textContent = "Add a delivery address";
      target.querySelector("[data-address-cancel]").hidden = true;
    };
    target.querySelectorAll("[data-address-edit]").forEach(button => button.addEventListener("click", () => {
      const address = addresses.find(item => item.id === Number(button.dataset.addressEdit));
      if (!address) return;
      form.dataset.addressId = String(address.id);
      Object.entries({ name: address.name, phone: address.phone, address: address.address, address2: address.address2, country_code: address.country_code, state: address.state, city: address.city, postal_code: address.postal_code, is_default: address.is_default }).forEach(([name, value]) => {
        if (form.elements[name].type === "checkbox") form.elements[name].checked = Boolean(value);
        else form.elements[name].value = value || "";
      });
      target.querySelector("[data-address-form-title]").textContent = "Edit delivery address";
      target.querySelector("[data-address-cancel]").hidden = false;
      form.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    target.querySelectorAll("[data-address-delete]").forEach(button => button.addEventListener("click", async () => {
      try {
        await apiRequest(`/api/account/addresses/${button.dataset.addressDelete}/`, { method: "DELETE" });
        toast("Delivery address removed.");
        loadCustomerSection("addresses");
      } catch (error) { toast(error.message); }
    }));
    target.querySelector("[data-address-cancel]").addEventListener("click", resetAddressForm);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      data.is_default = form.elements.is_default.checked;
      const addressId = form.dataset.addressId;
      try {
        await apiRequest(addressId ? `/api/account/addresses/${addressId}/` : "/api/account/addresses/", {
          method: addressId ? "PATCH" : "POST",
          body: JSON.stringify(data)
        });
        toast(addressId ? "Delivery address updated." : "Delivery address saved.");
        loadCustomerSection("addresses");
      } catch (error) { toast(error.message); }
    });
  }
  function handleAuthQueryState() {
    const params = new URLSearchParams(location.search);
    const emailVerified = params.get("email_verified");
    const resetValue = params.get("password_reset");
    if (emailVerified) {
      toast(emailVerified === "success" ? "Your email is verified. You can now sign in." : "That email verification link is invalid or has expired.");
      params.delete("email_verified");
    }
    if (resetValue) {
      const [uid, token] = resetValue.split("/");
      params.delete("password_reset");
      if (uid && token) openAccount("reset", { uid, token });
      else toast("That password reset link is invalid.");
    }
    const remaining = params.toString();
    history.replaceState(null, "", `${location.pathname}${remaining ? `?${remaining}` : ""}${location.hash}`);
  }
  function showTracking(initialId = "") {
    openModal({ title: "Where are my treats?", body: `<div class="modal-body"><p class="form-footnote" style="text-align:left;margin:0 0 13px">Enter the order number from your confirmation to see the latest update.</p><form id="tracking-form"><div class="form-field"><label for="tracking-number">Order number</label><input class="tracking-input" id="tracking-number" name="id" required placeholder="Order number from your confirmation" value="${escapeHtml(initialId)}"></div><button class="button button-gold form-submit" type="submit">Find my order <span>→</span></button></form><div id="tracking-result"></div></div>` });
    const form = root.querySelector("#tracking-form");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const id = new FormData(form).get("id").trim();
      const target = root.querySelector("#tracking-result");
      try {
        const response = await apiRequest(`/api/orders/track/?order_number=${encodeURIComponent(id)}`);
        if (!response.order) throw new Error("The store did not return this order.");
        target.innerHTML = trackingMarkup(response.order);
      } catch (error) {
        console.error("Order tracking failed.", error);
        target.innerHTML = `<div class="tracking-result"><p class="tracking-status">Tracking is unavailable right now.</p><p class="form-footnote">${escapeHtml(error.message)}</p></div>`;
      }
    });
    if (initialId) form.requestSubmit();
  }
  function trackingMarkup(order) {
    const statuses = ["confirmed", "preparing", "shipped", "delivered"];
    const labels = ["Confirmed", "Being prepared", "On its way", "Delivered"];
    const normalized = String(order.status || "confirmed").toLowerCase().replace(/\s+/g, "_");
    const statusMap = { paid: "confirmed", processing: "preparing", ready: "preparing", dispatched: "shipped", out_for_delivery: "shipped", complete: "delivered" };
    const status = statusMap[normalized] || normalized;
    const current = Math.max(0, statuses.indexOf(status));
    return `<div class="tracking-result"><span class="tracking-code">${escapeHtml(order.id || order.order_number || order.reference || "Order")}</span><p class="tracking-status">${escapeHtml(labels[current] || order.status || "Order received")}</p><div class="tracking-steps">${labels.map((label, index) => `<div class="tracking-step ${index < current ? "done" : ""} ${index === current ? "current" : ""}">${label}</div>`).join("")}</div></div>`;
  }
  function openReviewForm(productId) {
    if (!backendReady) { toast("Reviews are unavailable while the store service is offline."); return; }
    const product = getProduct(productId);
    if (!product) { toast("Choose a product to review."); return; }
    if (!user) {
      toast("Please sign in or create an account to leave a review.");
      openAccount("login");
      return;
    }
    openModal({ title: `Review ${product.name}`, body: `<div class="modal-body"><p class="form-footnote">Reviews are available to customers with a completed, paid order for this product.</p><form id="review-form"><input type="hidden" name="product_id" value="${escapeHtml(product.id)}">
      <div class="form-field"><label for="review-stars">Your rating</label><select id="review-stars" name="stars" required><option value="">Choose a rating</option><option value="5">★★★★★ — 5 stars</option><option value="4">★★★★ — 4 stars</option><option value="3">★★★ — 3 stars</option><option value="2">★★ — 2 stars</option><option value="1">★ — 1 star</option></select></div>
      <div class="form-field"><label for="review-text">What did you think?</label><textarea id="review-text" name="text" minlength="8" maxlength="400" required></textarea></div>
      <button class="button button-gold form-submit" type="submit">Submit verified review <span>→</span></button></form></div>` });
    root.querySelector("#review-form").addEventListener("submit", async event => {
      event.preventDefault();
      const review = Object.fromEntries(new FormData(event.currentTarget).entries());
      review.stars = Number(review.stars);
      try {
        const result = await apiRequest("/api/reviews/", { method: "POST", body: JSON.stringify(review) });
        if (!result.review) throw new Error("The store did not accept this review.");
        product.review_count = result.review_count;
        product.average_rating = result.average_rating;
        reviews.unshift(result.review);
        closeModal();
        renderProducts();
        renderReviews();
        toast("Your verified product review has been published.");
      } catch (error) {
        console.error("Review submission failed.", error);
        toast(error.message || "We could not save your review. Please try again.");
      }
    });
  }
  async function renderDashboard(tab = activeDashboard) {
    activeDashboard = tab;
    if (!backendReady) { toast("The owner dashboard is unavailable while the store service is offline."); return; }
    if (!isOwner) {
      openAccount("owner");
      return;
    }
    openModal({ title: "Selvi Sweets · Owner", body: `<div class="modal-body"><p class="form-footnote">Loading the latest store data…</p></div>` });
    let data;
    try {
      data = await apiRequest("/api/owner/dashboard/");
    } catch (error) {
      console.error("Owner dashboard request failed.", error);
      openModal({ title: "Owner dashboard unavailable", body: `<div class="modal-body"><p>${escapeHtml(error.message)}</p></div>` });
      return;
    }
    const tabs = ["orders", "products", "customers", "inventory", "shipping"];
    const packSizes = ["0.25", "0.5", "1"];
    const productEditor = product => {
      const id = product?.id || "";
      const productPacks = product?.pack_sizes || packSizes;
      const image = product?.image || "";
      return `<form class="product-admin-card" ${product ? `data-product-editor="${escapeHtml(id)}"` : 'id="add-product-form"'}>
        <div class="product-admin-heading"><div><h4>${product ? escapeHtml(product.name) : "Add a product"}</h4><p>${product ? "Update product details and publish changes to the storefront." : "Create a product that will appear in the customer catalog."}</p></div>
          <div class="product-admin-photo"><img class="product-admin-preview" src="${escapeHtml(image)}" alt="" ${image ? "" : "hidden"}><span ${image ? "hidden" : ""}>Product photo preview</span></div></div>
        <div class="product-admin-fields">
          <div class="form-field"><label>Product name</label><input name="name" maxlength="160" value="${escapeHtml(product?.name || "")}" required></div>
          <div class="form-field"><label>Category</label><select name="category"><option value="sweets" ${product?.category === "sweets" ? "selected" : ""}>Sweets</option><option value="snacks" ${product?.category === "snacks" ? "selected" : ""}>Karam</option></select></div>
          <div class="form-field"><label>Price per kg (₹)</label><input name="price" type="number" min="0.01" step="0.01" value="${escapeHtml(product?.price || "")}" required></div>
          <div class="form-field"><label>Stock (kg)</label><input name="stock" type="number" min="0" step="0.001" value="${escapeHtml(product?.stock || "0")}" required></div>
          <div class="form-field product-admin-description"><label>Description</label><textarea name="description" rows="3" maxlength="2000" placeholder="Describe this product">${escapeHtml(product?.description || "")}</textarea></div>
          <div class="form-field product-admin-upload"><label>Upload product photo</label><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG, or WebP · maximum 5 MB</small></div>
        </div>
        <fieldset class="pack-size-options"><legend>Available pack sizes</legend>${packSizes.map(size => `<label><input type="checkbox" name="pack_sizes" value="${size}" ${productPacks.includes(size) ? "checked" : ""}> ${packLabel(size)}</label>`).join("")}</fieldset>
        <div class="product-admin-flags"><label><input type="checkbox" name="is_available" ${product?.is_available !== false ? "checked" : ""}> Available for orders</label><label><input type="checkbox" name="is_active" ${product?.is_active !== false ? "checked" : ""}> Published on website</label></div>
        <div class="product-admin-actions"><button class="button button-gold" type="submit">${product ? "Save product" : "Add product"}</button>${product ? `<button class="button button-outline" type="button" data-delete-product="${escapeHtml(id)}">Delete product</button>` : ""}</div>
      </form>`;
    };
    let panel = "";
    if (tab === "orders") {
      const statuses = ["awaiting_payment", "confirmed", "preparing", "shipped", "delivered", "cancelled"];
      panel = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Country</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead><tbody>${data.orders.length ? data.orders.map(order => `<tr><td title="${escapeHtml(order.id)}">${escapeHtml(order.id.slice(0, 8))}</td><td>${escapeHtml(order.customer?.name || "—")}<br><small>${escapeHtml(order.customer?.email || "")}</small></td><td>${escapeHtml(order.country_code)}</td><td>${money(order.total)}</td><td>${order.payment_method === "cod" ? `<select aria-label="Cash on delivery payment for order ${escapeHtml(order.id)}" data-order-payment="${escapeHtml(order.id)}"><option value="unpaid" ${order.payment_status === "unpaid" ? "selected" : ""}>COD unpaid</option><option value="paid" ${order.payment_status === "paid" ? "selected" : ""}>COD paid</option></select>` : escapeHtml(order.payment_status)}</td><td><select aria-label="Status for order ${escapeHtml(order.id)}" data-order-status="${escapeHtml(order.id)}">${statuses.map(status => `<option value="${status}" ${order.status === status ? "selected" : ""}>${status.replaceAll("_", " ")}</option>`).join("")}</select></td></tr>`).join("") : `<tr><td colspan="6">No orders yet.</td></tr>`}</tbody></table></div>`;
    } else if (tab === "products") {
      panel = `<div class="product-admin-list">${productEditor(null)}${data.products.map(productEditor).join("") || `<p class="empty-products">No products in the catalog yet.</p>`}</div>`;
    } else if (tab === "customers") {
      panel = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Orders</th></tr></thead><tbody>${data.customers.length ? data.customers.map(customer => `<tr><td>${escapeHtml(customer.name)}</td><td>${escapeHtml(customer.email)}</td><td>${escapeHtml(customer.phone || "—")}</td><td>${customer.orders}</td></tr>`).join("") : `<tr><td colspan="4">No customer accounts yet.</td></tr>`}</tbody></table></div>`;
    } else if (tab === "inventory") {
      panel = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price / kg</th><th>Stock (kg)</th></tr></thead><tbody>${data.products.map(product => `<tr><td>${escapeHtml(product.name)}</td><td>${escapeHtml(product.category)}</td><td>${money(product.price)}</td><td><input aria-label="Stock for ${escapeHtml(product.name)}" type="number" min="0" step="0.001" value="${Number(product.stock || 0)}" data-stock="${escapeHtml(product.id)}"></td></tr>`).join("")}</tbody></table></div>`;
    } else {
      const zoneOptions = `<option value="">Choose a shipping zone</option>${data.zones.map(zone => `<option value="${zone.id}">${escapeHtml(zone.name)}</option>`).join("")}`;
      panel = `<h3>Shipping zones · INR</h3><form class="admin-inline-form" id="create-zone-form"><div class="form-field"><label>Zone name</label><input name="name" required></div><div class="form-field"><label>Base fee (₹)</label><input name="base_fee_inr" type="number" min="0" step="0.01" value="0" required></div><div class="form-field"><label>Fee per kg (₹)</label><input name="fee_per_kg_inr" type="number" min="0" step="0.01" value="0" required></div><div class="form-field"><label>Free shipping over (₹, optional)</label><input name="free_shipping_over_inr" type="number" min="0" step="0.01"></div><div class="form-field"><label>Postal prefixes (comma separated)</label><input name="postal_prefixes" placeholder="626, 627"></div><label><input type="checkbox" name="cod_enabled"> Enable cash on delivery</label><label><input type="checkbox" name="razorpay_enabled"> Enable eligible Razorpay payment</label><button class="button button-gold" type="submit">Create zone</button></form>
        <div class="shipping-zone-list">${data.zones.map(zone => `<form class="shipping-zone-card" data-zone-form="${zone.id}"><h4>${escapeHtml(zone.name)}</h4><div class="form-grid"><div class="form-field"><label>Base fee (₹)</label><input name="base_fee_inr" type="number" min="0" step="0.01" value="${escapeHtml(zone.base_fee_inr)}" required></div><div class="form-field"><label>Fee per kg (₹)</label><input name="fee_per_kg_inr" type="number" min="0" step="0.01" value="${escapeHtml(zone.fee_per_kg_inr)}" required></div><div class="form-field"><label>Free shipping over (₹, optional)</label><input name="free_shipping_over_inr" type="number" min="0" step="0.01" value="${escapeHtml(zone.free_shipping_over_inr)}"></div><div class="form-field"><label>Postal prefixes</label><input name="postal_prefixes" value="${escapeHtml((zone.postal_prefixes || []).join(", "))}"></div></div><label><input type="checkbox" name="cod_enabled" ${zone.cod_enabled ? "checked" : ""}> Cash on delivery</label> <label><input type="checkbox" name="razorpay_enabled" ${zone.razorpay_enabled ? "checked" : ""}> Razorpay (only with server keys)</label> <label><input type="checkbox" name="is_active" ${zone.is_active ? "checked" : ""}> Active zone</label> <button class="button button-outline" type="submit">Save zone</button></form>`).join("") || `<p>No zones configured. Delivery remains unavailable until a zone is configured and assigned.</p>`}</div>
        <details class="country-shipping"><summary>Country delivery settings (${data.countries.length} countries)</summary><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Country</th><th>Delivery enabled</th><th>Zone</th><th></th></tr></thead><tbody>${data.countries.map(country => `<tr><td>${escapeHtml(country.name)} (${escapeHtml(country.code)})</td><td><input type="checkbox" aria-label="Enable delivery to ${escapeHtml(country.name)}" data-country-enabled="${escapeHtml(country.code)}" ${country.enabled ? "checked" : ""}></td><td><select data-country-zone="${escapeHtml(country.code)}">${zoneOptions.replace(`value="${country.zone_id || ""}"`, `value="${country.zone_id || ""}" selected`)}</select></td><td><button class="button button-outline" type="button" data-save-country="${escapeHtml(country.code)}">Save</button></td></tr>`).join("")}</tbody></table></div></details>`;
    }
    const metrics = data.metrics || {};
    const dashboardStats = [
      ["ORDERS", metrics.orders || 0],
      ["PAID SALES · ALL TIME", money(metrics.sales_inr)],
      ["PAID TODAY", money(metrics.daily_sales_inr)],
      ["PAID THIS MONTH", money(metrics.monthly_sales_inr)],
      ["CUSTOMERS", metrics.customers || 0],
      ["PRODUCTS", metrics.products || 0]
    ].map(([label, value]) => `<div class="dashboard-stat"><small>${label}</small><strong>${value}</strong></div>`).join("");
    openModal({ title: "Selvi Sweets · Owner", body: `<div class="modal-body"><div class="dashboard-stats">${dashboardStats}</div><div class="dashboard-tabs">${tabs.map(name => `<button type="button" class="dashboard-tab ${name === tab ? "active" : ""}" data-dashboard-tab="${name}">${name[0].toUpperCase() + name.slice(1)}</button>`).join("")}</div>${panel}<p class="form-footnote">Changes are saved to the Selvi Sweets service and shared across devices.</p></div>` });
    root.querySelectorAll("[data-order-status] option[value='cancelled']").forEach(option => { option.textContent = "Reject / cancel"; });
    root.querySelectorAll("[data-dashboard-tab]").forEach(button => button.addEventListener("click", () => renderDashboard(button.dataset.dashboardTab)));
    root.querySelectorAll("[data-order-status]").forEach(select => select.addEventListener("change", async () => {
      try {
        await apiRequest(`/api/owner/orders/${encodeURIComponent(select.dataset.orderStatus)}/`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
        toast("Order status updated. An email update was requested.");
        renderDashboard("orders");
      } catch (error) {
        console.error("Order status update failed.", error);
        toast(error.message || "Could not update this order.");
      }
    }));
    root.querySelectorAll("[data-order-payment]").forEach(select => select.addEventListener("change", async () => {
      try {
        await apiRequest(`/api/owner/orders/${encodeURIComponent(select.dataset.orderPayment)}/`, { method: "PATCH", body: JSON.stringify({ payment_status: select.value }) });
        toast("Cash-on-delivery payment confirmation saved.");
        renderDashboard("orders");
      } catch (error) {
        console.error("Cash-on-delivery payment update failed.", error);
        toast(error.message || "Could not update this payment.");
        renderDashboard("orders");
      }
    }));
    root.querySelectorAll("[data-stock]").forEach(input => input.addEventListener("change", async () => {
      try {
        await apiRequest(`/api/owner/products/${encodeURIComponent(input.dataset.stock)}/`, { method: "PATCH", body: JSON.stringify({ stock: input.value }) });
        toast("Inventory updated.");
        renderDashboard("inventory");
      } catch (error) {
        console.error("Inventory update failed.", error);
        toast(error.message || "Could not update inventory.");
      }
    }));
    root.querySelectorAll(".product-admin-card").forEach(form => {
      const imageInput = form.querySelector('input[name="image"]');
      imageInput.addEventListener("change", () => {
        const file = imageInput.files[0];
        if (!file) return;
        const preview = form.querySelector(".product-admin-preview");
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
        form.querySelector(".product-admin-photo span").hidden = true;
      });
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const payload = new FormData(form);
        payload.set("pack_sizes", JSON.stringify(payload.getAll("pack_sizes")));
        payload.set("is_available", form.elements.is_available.checked ? "true" : "false");
        payload.set("is_active", form.elements.is_active.checked ? "true" : "false");
        payload.set("alt", form.elements.name.value.trim());
        const isNew = form.id === "add-product-form";
        const slug = form.elements.name.value.trim().toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        if (isNew) payload.set("id", slug);
        const submitButton = form.querySelector('[type="submit"]');
        submitButton.disabled = true;
      try {
        await apiRequest(isNew ? "/api/owner/products/" : `/api/owner/products/${encodeURIComponent(form.dataset.productEditor)}/`, {
          method: "POST",
          body: payload
        });
        await loadStoreData();
        toast(isNew ? "Product added to the catalog." : "Product details saved.");
        renderDashboard("products");
      } catch (error) {
        console.error("Product save failed.", error);
        toast(error.message || "Could not save this product.");
        submitButton.disabled = false;
      }
      });
    });
    root.querySelectorAll("[data-delete-product]").forEach(button => button.addEventListener("click", async () => {
      const slug = button.dataset.deleteProduct;
      if (!confirm("Delete this product? Products with purchase history must be deactivated instead.")) return;
      try {
        await apiRequest(`/api/owner/products/${encodeURIComponent(slug)}/`, { method: "DELETE" });
        await loadStoreData();
        toast("Product deleted.");
        renderDashboard("products");
      } catch (error) {
        console.error("Product deletion failed.", error);
        toast(error.message || "Could not delete this product.");
      }
    }));
    const createZoneForm = root.querySelector("#create-zone-form");
    if (createZoneForm) createZoneForm.addEventListener("submit", async event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(createZoneForm).entries());
      const payload = {
        ...values,
        postal_prefixes: values.postal_prefixes.split(",").map(prefix => prefix.trim()).filter(Boolean),
        cod_enabled: createZoneForm.elements.cod_enabled.checked,
        razorpay_enabled: createZoneForm.elements.razorpay_enabled.checked
      };
      try {
        await apiRequest("/api/owner/shipping-zones/", { method: "POST", body: JSON.stringify(payload) });
        toast("Shipping zone created. Assign countries to enable delivery.");
        renderDashboard("shipping");
      } catch (error) {
        console.error("Shipping zone creation failed.", error);
        toast(error.message || "Could not create this shipping zone.");
      }
    });
    root.querySelectorAll("[data-zone-form]").forEach(form => form.addEventListener("submit", async event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      const payload = {
        ...values,
        postal_prefixes: values.postal_prefixes.split(",").map(prefix => prefix.trim()).filter(Boolean),
        cod_enabled: form.elements.cod_enabled.checked,
        razorpay_enabled: form.elements.razorpay_enabled.checked,
        is_active: form.elements.is_active.checked
      };
      try {
        await apiRequest(`/api/owner/shipping-zones/${form.dataset.zoneForm}/`, { method: "PATCH", body: JSON.stringify(payload) });
        toast("Shipping zone saved.");
        renderDashboard("shipping");
      } catch (error) {
        console.error("Shipping zone update failed.", error);
        toast(error.message || "Could not update this shipping zone.");
      }
    }));
    root.querySelectorAll("[data-save-country]").forEach(button => button.addEventListener("click", async () => {
      const code = button.dataset.saveCountry;
      const enabled = root.querySelector(`[data-country-enabled="${CSS.escape(code)}"]`).checked;
      const zoneId = root.querySelector(`[data-country-zone="${CSS.escape(code)}"]`).value;
      try {
        await apiRequest(`/api/owner/countries/${encodeURIComponent(code)}/`, { method: "PATCH", body: JSON.stringify({ enabled, zone_id: zoneId || null }) });
        toast(enabled ? "Country delivery settings saved." : "Delivery disabled for this country.");
        renderDashboard("shipping");
      } catch (error) {
        console.error("Country delivery setting update failed.", error);
        toast(error.message || "Could not save this country's delivery settings.");
      }
    }));
  }
  function wireEvents() {
    productGrid.addEventListener("click", event => {
      const button = event.target.closest("[data-add]");
      if (button) {
        const pack = button.closest(".product-card").querySelector("[data-pack]");
        addToCart(button.dataset.add, Number(pack.value));
      }
    });
    productGrid.addEventListener("change", event => {
      const pack = event.target.closest("[data-pack]");
      if (!pack) return;
      const product = getProduct(pack.dataset.pack);
      const price = product && productPrice(product, Number(pack.value));
      const output = productGrid.querySelector(`[data-pack-price="${CSS.escape(pack.dataset.pack)}"]`);
      if (output && price !== undefined) output.textContent = money(price);
    });
    document.querySelectorAll(".category-tab").forEach(button => button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      document.querySelectorAll(".category-tab").forEach(tab => tab.classList.toggle("active", tab === button));
      renderProducts();
    }));
    document.querySelectorAll("[data-nav-category]").forEach(link => link.addEventListener("click", () => {
      activeCategory = link.dataset.navCategory;
      document.querySelectorAll(".category-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.category === activeCategory));
      renderProducts();
      document.querySelector(".mobile-nav").classList.remove("open");
    }));
    document.getElementById("product-search").addEventListener("input", renderProducts);
    document.querySelector(".search-toggle").addEventListener("click", () => {
      document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
      window.setTimeout(() => document.getElementById("product-search").focus(), 250);
    });
    document.querySelector(".cart-button").addEventListener("click", renderCart);
    document.querySelectorAll(".account-toggle").forEach(button => button.addEventListener("click", () => openAccount("login")));
    document.querySelectorAll('[data-action="track"]').forEach(button => button.addEventListener("click", () => showTracking()));
    productGrid.addEventListener("click", event => {
      const button = event.target.closest("[data-review-product]");
      if (button) openReviewForm(button.dataset.reviewProduct);
    });
    document.querySelector('[data-action="owner"]').addEventListener("click", () => renderDashboard());
    document.querySelector(".menu-toggle").addEventListener("click", event => {
      const menu = document.querySelector(".mobile-nav");
      const isOpen = menu.classList.toggle("open");
      event.currentTarget.setAttribute("aria-expanded", String(isOpen));
    });
    document.getElementById("newsletter-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = new FormData(form).get("email");
      try {
        const result = await apiRequest("/api/newsletter/", { method: "POST", body: JSON.stringify({ email }) });
        if (!result.subscribed) throw new Error("The store did not confirm your subscription.");
        toast("You’re on the list. Look out for a little note from us!");
        form.reset();
      } catch (error) {
        console.error("Newsletter subscription failed.", error);
        toast(error.message || "We could not subscribe you. Please try again.");
      }
    });
    document.addEventListener("keydown", event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.getElementById("product-search").focus();
        document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
      }
      if (event.key === "Escape") {
        closeModal();
        document.querySelector(".mobile-nav").classList.remove("open");
      }
    });
    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      showInstallBanner();
    });
  }
  function showInstallBanner() {
    if (document.querySelector(".install-banner")) return;
    const banner = document.createElement("div");
    banner.className = "install-banner visible";
    banner.innerHTML = `<span>Keep Selvi Sweets close</span><button type="button">Install app</button>`;
    document.body.appendChild(banner);
    banner.querySelector("button").addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      banner.remove();
    });
  }

  document.getElementById("current-year").textContent = new Date().getFullYear();
  updateCartCount();
  renderProducts();
  renderReviews();
  wireEvents();
  loadStoreData().catch(error => {
    console.error("The Selvi Sweets service could not be loaded.", error);
    toast(`Store service unavailable. Checkout and account actions are disabled. ${error.message}`);
  });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(error => console.error("PWA service worker registration failed.", error)));
  }
})();
