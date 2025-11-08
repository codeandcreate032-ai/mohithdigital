// Import everything we need from our root firebase config
import {
    auth,
    db,
    storage,
    logOut,
    collection,
    getDocs,
    getDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    where,
    orderBy,
    limit,
    serverTimestamp,
    onAuthStateChanged,
    onSnapshot
} from '../../js/firebase-config.js';

// Import storage specific functions
import { ref as storageRef, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-storage.js';

// Import our managers
import { ProductManager } from './products.js';
import { OrderManager } from './orders.js';

class AdminDashboard {
  constructor() {
    this.currentSection = 'overview';
    this.productManager = new ProductManager();
    this.orderManager = new OrderManager();

    // Auth listener using modular onAuthStateChanged
    onAuthStateChanged(auth, async (user) => {
      if (user) {
        // Initialize once user is authenticated
        this.setupEventListeners();
        await this.loadAdminProfile(user);
        await this.loadDashboardData();
        this.setupRealtimeListeners();
      } else {
          // Not logged in -> redirect to auth page
          window.location.href = 'Auth/auth.html';
      }
    });
  }

  // -------------------- Event wiring --------------------
  setupRealtimeListeners() {
    // Listen for new orders in realtime
    onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added') {
            this.showMessage('New order received!', 'info');
            this.loadDashboardData();
          }
        });
      },
      (error) => console.error('Orders listener error:', error)
    );
  }

  setupEventListeners() {
    // Sidebar navigation
    document.querySelectorAll('.sidebar-menu a[data-section]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        this.switchSection(link.dataset.section);
      });
    });

    // Order status filter
    const statusFilter = document.getElementById('orderStatusFilter');
    if (statusFilter) {
      statusFilter.addEventListener('change', () => this.filterOrders());
    }

    // Order date filter
    const dateFilter = document.getElementById('orderDateFilter');
    if (dateFilter) {
      dateFilter.addEventListener('change', () => this.filterOrders());
    };

    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          await logOut();
          window.location.href = 'Auth/auth.html';
        } catch (err) {
          console.error('Logout error:', err);
          this.showError('Failed to log out');
        }
      });
    }

    // Add product buttons (overview and products page)
    const addProductBtns = document.querySelectorAll('#addProductBtn, #addNewProductBtn, .add-product-btn');
    addProductBtns.forEach(btn => {
      btn.addEventListener('click', () => this.showAddProductModal());
    });
  }

  // -------------------- Admin profile --------------------
  async loadAdminProfile(user) {
    try {
      const q = query(collection(db, 'users'), where('uid', '==', user.uid));
      const snap = await getDocs(q);
      const data = snap.docs[0]?.data();

      const nameEl = document.getElementById('adminName');
      const emailEl = document.getElementById('adminEmail');
      if (nameEl) nameEl.textContent = data?.displayName || user.displayName || 'Admin';
      if (emailEl) emailEl.textContent = user.email || data?.email || '';
    } catch (err) {
      console.error('loadAdminProfile error', err);
      this.showError('Failed to load profile');
      if (err && err.code === 'permission-denied') this.showFirestorePermissionBanner();
    }
  }

  // -------------------- Recent orders (one-time fetch to save reads) --------------------
  async loadRecentOrders() {
    try {
      const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(10));
      const snap = await getDocs(q);
      this.renderRecentOrders(snap);
    } catch (err) {
      console.warn('loadRecentOrders error', err);
    }
  }

  renderRecentOrders(snapshot) {
    // dashboard.html uses a tbody with id recentOrdersTable
    const tbody = document.getElementById('recentOrdersTable');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (snapshot.empty) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center">No recent orders</td></tr>`;
      return;
    }

    snapshot.forEach(d => {
      const o = d.data();
      const date = o.createdAt && typeof o.createdAt.toDate === 'function' ? o.createdAt.toDate() : new Date(o.createdAt || Date.now());
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${d.id}</td>
        <td>${o.customerName || ''}</td>
        <td>${(o.items && o.items[0]?.name) || ''}</td>
  <td>${this.getCurrencySymbol(o.priceType || 'USD')}${o.total || 0}</td>
        <td>${o.status || ''}</td>
        <td>${date.toLocaleString()}</td>
        <td>
          <button class="btn view-order" data-id="${d.id}">View</button>
          <button class="btn delete-order" data-id="${d.id}">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  // -------------------- Dashboard data --------------------
  async loadDashboardData() {
    try {
      // Check if user is authenticated
      if (!auth.currentUser) {
        console.warn('No authenticated user found');
          window.location.href = 'Auth/auth.html';
        return;
      }

      // Ensure current user can read admin data by checking role in users/{uid}
      const meDoc = await getDoc(doc(db, 'users', auth.currentUser.uid));
      const me = meDoc.exists() ? meDoc.data() : null;
      const isAdmin = me?.role === 'admin';

      let productsSnap = { size: 0, docs: [] };
      let ordersSnap = { size: 0, docs: [] };
      let usersSnap = { size: 0, docs: [] };

      if (isAdmin) {
        // Only attempt admin collection reads if the user is admin
        const [pSnap, oSnap, uSnap] = await Promise.all([
          getDocs(collection(db, 'products')),
          getDocs(collection(db, 'orders')),
          getDocs(collection(db, 'users'))
        ]);
        productsSnap = pSnap;
        ordersSnap = oSnap;
        usersSnap = uSnap;
      } else {
        // Not admin: skip admin reads (avoid permission-denied)
        console.warn('User is not admin; skipping admin collection reads.');
      }

      const elProducts = document.getElementById('totalProducts');
      const elOrders = document.getElementById('totalOrders');
      const elUsers = document.getElementById('totalUsers');
      const elRevenue = document.getElementById('totalRevenue');

      if (elProducts) elProducts.textContent = String(productsSnap.size || 0);
      if (elOrders) elOrders.textContent = String(ordersSnap.size || 0);
      if (elUsers) elUsers.textContent = String(usersSnap.size || 0);

      const revenue = (ordersSnap.docs || []).reduce((sum, d) => sum + ((d.data().amount) || 0), 0);
      if (elRevenue) elRevenue.textContent = '₹' + revenue.toLocaleString('en-IN');

      // load current section's data
      await this.loadSectionData(this.currentSection);
    } catch (err) {
      console.error('loadDashboardData error', err);
      this.showError('Failed to load dashboard data');
      if (err && err.code === 'permission-denied') this.showFirestorePermissionBanner();
    }
  }

  async loadSectionData(section) {
    switch (section) {
      case 'products':
        return this.loadProducts();
      case 'orders':
        return this.loadOrders();
      case 'users':
        return this.loadUsers();
      case 'settings':
        return this.loadSettings();
      default:
        return Promise.resolve();
    }
  }

  // -------------------- Section switch --------------------
  async switchSection(section) {
    try {
      // Update section visibility (HTML uses .content-section and ids like 'products')
      const all = document.querySelectorAll('.content-section');
      all.forEach(el => el.classList.remove('active'));

      const target = document.getElementById(section);
      if (target) {
        target.classList.add('active');

        // Show loading state in the target section's content area (if present)
        const container = target.querySelector('#' + section + 'Container') || target.querySelector('.table-container') || target.querySelector('.section-content');
        if (container) {
          container.innerHTML = '<div class="loading">Loading...</div>';
        }
      }

      // Update sidebar active state
      document.querySelectorAll('.sidebar-menu a').forEach(a => a.classList.remove('active'));
      const active = document.querySelector(`.sidebar-menu a[data-section="${section}"]`);
      if (active) active.classList.add('active');

      // Update current section and load data
      this.currentSection = section;
      await this.loadSectionData(section);
    } catch (error) {
      console.error('Error switching section:', error);
      this.showError(`Failed to load ${section} section`);
    }
  }

  // -------------------- Products --------------------
  async loadProducts() {
    const container = document.getElementById('productsContainer') || document.getElementById('productsList');
    if (!container) return;
    try {
      const snap = await getDocs(collection(db, 'products'));
      if (snap.empty) {
        container.innerHTML = '<p class="empty-state">No products found</p>';
        return;
      }

      const table = document.createElement('table');
      table.className = 'products-table';
      table.innerHTML = `
        <thead>
          <tr><th>Image</th><th>Name</th><th>Price</th><th>Category</th><th>Actions</th></tr>
        </thead>
        <tbody></tbody>
      `;
      const tbody = table.querySelector('tbody');

      snap.forEach(s => {
        const p = s.data();
        const tr = document.createElement('tr');
        const sym = this.getCurrencySymbol(p.priceType || 'USD');
        tr.innerHTML = `
          <td><img src="${p.imageUrl || ''}" width="50" alt="${p.name || ''}"></td>
          <td>${p.name || ''}</td>
          <td>${sym}${p.price || 0}</td>
          <td>${p.category || ''}</td>
          <td>
            <button class="btn edit-product" data-id="${s.id}">Edit</button>
            <button class="btn delete-product" data-id="${s.id}">Delete</button>
          </td>
        `;
        tbody.appendChild(tr);
      });

      container.innerHTML = '';
      container.appendChild(table);
      this.addProductEventListeners();
    } catch (err) {
      console.error('loadProducts error', err);
      this.showError('Failed to load products');
    }
  }

  addProductEventListeners() {
    document.querySelectorAll('.edit-product').forEach(btn => btn.addEventListener('click', (e) => this.editProduct(e.currentTarget.dataset.id)));
    document.querySelectorAll('.delete-product').forEach(btn => btn.addEventListener('click', (e) => this.deleteProduct(e.currentTarget.dataset.id)));
  }

  showAddProductModal() {
    // Build and show a simple Add Product modal (creates product in Firestore)
    if (this._addProductModal) {
      this._addProductModal.style.display = 'flex';
      setTimeout(() => this._addProductModal.classList.add('active'), 10);
      return;
    }

    // Add modal styles if not already present
    if (!document.getElementById('modalStyles')) {
      const style = document.createElement('style');
      style.id = 'modalStyles';
      style.textContent = `
        .modal {
          display: none;
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0,0,0,0.5);
          z-index: 1000;
          opacity: 0;
          transition: opacity 0.2s ease;
          justify-content: center;
          align-items: center;
        }
        .modal.active {
          opacity: 1;
        }
        .modal-content {
          background: white;
          padding: 2rem;
          border-radius: 8px;
          min-width: 400px;
          transform: translateY(-20px);
          transition: transform 0.2s ease;
        }
        .modal.active .modal-content {
          transform: translateY(0);
        }
        .form-group {
          margin-bottom: 1rem;
        }
        .form-group label {
          display: block;
          margin-bottom: 0.5rem;
          font-weight: 500;
        }
        .form-group input {
          width: 100%;
          padding: 0.5rem;
          border: 1px solid #ddd;
          border-radius: 4px;
        }
      `;
      document.head.appendChild(style);
    }

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'addProductModal';
    modal.style.display = 'flex';
    modal.innerHTML = `
      <div class="modal-content">
        <span class="close-btn">&times;</span>
        <h3>Add New Product</h3>
        <form id="addProductForm">
          <div class="form-group">
            <label>Name</label>
            <input id="p_name" required placeholder="Product name">
          </div>
          <div class="form-group" style="display: flex; gap: 10px;">
            <div style="flex: 2;">
              <label>Price</label>
              <input id="p_price" type="number" step="0.01" required placeholder="0.00">
            </div>
            <div style="flex: 1;">
              <label>Currency</label>
              <select id="p_currency">
                <option value="USD">$ USD</option>
                <option value="INR">₹ INR</option>
                <option value="EUR">€ EUR</option>
                <option value="GBP">£ GBP</option>
              </select>
            </div>
          </div>
          <div class="form-group">
            <label>Category</label>
            <select id="p_category" required onchange="updateSubcategories()">
              <option value="">Select Category</option>
              <option value="ppt">PowerPoint</option>
              <option value="web">Web Design</option>
              <option value="logo">Logos</option>
              <option value="ui">UI Kits</option>
              <option value="mobile">Mobile Apps</option>
              <option value="docs">Documentation</option>
              <option value="video">Video Templates</option>
              <option value="social">Social Media</option>
              <option value="cards">Cards</option>
              <option value="invitations">Invitations</option>
              <option value="pamphlets">Pamphlets</option>
            </select>
          </div>
          <div class="form-group" id="subcategoryGroup" style="display: none;">
            <label>Subcategory</label>
            <select id="p_subcategory">
              <option value="">Select Subcategory</option>
            </select>
          </div>
          <div class="form-group">
            <label>Badge</label>
            <select id="p_badge">
              <option value="">No Badge</option>
              <option value="New">New</option>
              <option value="Featured">Featured</option>
              <option value="Popular">Popular</option>
              <option value="Premium">Premium</option>
              <option value="Sale">Sale</option>
              <option value="Trending">Trending</option>
            </select>
          </div>
          <div class="form-group">
            <label>Main Image URL</label>
            <input id="p_image" required placeholder="https://example.com/image.jpg">
          </div>
          <div class="form-group">
            <label>YouTube Video URL (Optional)</label>
            <input id="p_video" placeholder="https://www.youtube.com/watch?v=...">
            <small class="help-text">Add a product demo or preview video</small>
          </div>
          <div class="form-group">
            <label>Screenshots (2-6 images)</label>
            <div id="screenshotInputs">
              <div class="screenshot-row">
                <input type="text" class="screenshot-input" placeholder="Screenshot URL 1" required>
                <input type="text" class="screenshot-input" placeholder="Screenshot URL 2" required>
              </div>
              <button type="button" class="btn btn-small" id="addScreenshotBtn">+ Add Screenshot</button>
            </div>
          </div>
          <div class="form-group">
            <label>Description</label>
            <textarea id="p_description" rows="3" required placeholder="Product description"></textarea>
          </div>
          <div style="margin-top:12px">
            <button type="submit" class="btn btn-primary">Create Product</button>
            <button type="button" class="btn" id="cancelAddProduct">Cancel</button>
          </div>
          <style>
            .screenshot-row {
              display: flex;
              gap: 10px;
              margin-bottom: 10px;
            }
            .screenshot-input {
              flex: 1;
              padding: 8px;
              border: 1px solid #ddd;
              border-radius: 4px;
            }
            .help-text {
              color: #666;
              font-size: 0.85em;
              margin-top: 4px;
              display: block;
            }
            #addScreenshotBtn {
              background: #f0f0f0;
              border: 1px dashed #ccc;
              padding: 4px 8px;
              font-size: 0.9em;
            }
          </style>
        </form>
      </div>
    `;

    // Wire up modal controls
    modal.querySelector('.close-btn').onclick = () => {
      modal.classList.remove('active');
      setTimeout(() => modal.style.display = 'none', 200);
    };
    modal.querySelector('#cancelAddProduct').onclick = () => modal.querySelector('.close-btn').click();

    // Bind add screenshot button correctly (inline onclick in the template won't reference this)
    const addSsBtn = modal.querySelector('#addScreenshotBtn');
    if (addSsBtn) {
      addSsBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.addScreenshotInput();
      });
    }

    // Expose updateSubcategories helper for the inline onchange in the template
    window.updateSubcategories = this.updateSubcategories.bind(this);

    modal.querySelector('#addProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('p_name').value.trim();
      const price = parseFloat(document.getElementById('p_price').value) || 0;
      const currency = document.getElementById('p_currency').value;
      const category = document.getElementById('p_category').value;
      const subcategory = document.getElementById('p_subcategory').value;
      const badge = document.getElementById('p_badge').value;
      const image = document.getElementById('p_image').value.trim();
      const video = document.getElementById('p_video').value.trim();
      const description = document.getElementById('p_description').value.trim();

      try {
        // If currently editing, update the product
        if (this._editingProductId) {
          await this.updateExistingProduct(this._editingProductId, {
            name,
            price,
            currency,
            category,
            subcategory,
            badge,
            image,
            video,
            description
          });
          this.showMessage('Product updated', 'success');
          this._editingProductId = null;
        } else {
          await this.addNewProduct({ 
            name, 
            price, 
            currency, 
            category, 
            subcategory, 
            badge, 
            image,
            video,
            description 
          });
          this.showMessage('Product created', 'success');
        }

        // close and reset
        modal.querySelector('.close-btn').click();
        modal.querySelector('#addProductForm').reset();
        const ssContainer = modal.querySelector('#screenshotInputs');
        if (ssContainer) {
          const rows = ssContainer.querySelectorAll('.screenshot-row');
          rows.forEach((r,i) => { if (i>0) r.remove(); });
          const inputs = ssContainer.querySelectorAll('.screenshot-input');
          inputs.forEach(inp => inp.value = '');
          const addBtn = modal.querySelector('#addScreenshotBtn');
          if (addBtn) addBtn.style.display = '';
        }
      } catch (err) {
        console.error('add product failed', err);
        if (err && err.code === 'permission-denied') {
          this.showAddProductPermissionError();
        } else {
          this.showError('Failed to add product');
        }
      }
    });

    document.body.appendChild(modal);
    this._addProductModal = modal;
    setTimeout(() => modal.classList.add('active'), 10);

    // Populate categories select from shared CATEGORIES if available
    try {
      const catSelect = modal.querySelector('#p_category');
      if (catSelect && window.CATEGORIES) {
        catSelect.innerHTML = '<option value="">Select Category</option>' + Object.keys(window.CATEGORIES).map(k => `<option value="${k}">${window.CATEGORIES[k].name}</option>`).join('');
      }
    } catch (err) {
      // ignore
    }
  }

  updateSubcategories() {
    const category = document.getElementById('p_category')?.value;
    const subcategoryGroup = document.getElementById('subcategoryGroup');
    const subcategorySelect = document.getElementById('p_subcategory');

    try {
      const list = window.CATEGORIES || {};
      const info = list[category];
      const subs = info?.subcategories || [];
      if (subs.length > 0) {
        subcategoryGroup.style.display = 'block';
        subcategorySelect.innerHTML = '<option value="">Select Subcategory</option>' + subs.map(s => `<option value="${s}">${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('');
      } else {
        subcategoryGroup.style.display = 'none';
        subcategorySelect.innerHTML = '<option value="">Select Subcategory</option>';
      }
    } catch (err) {
      // fallback to previous behavior
      if (category === 'web') {
        subcategoryGroup.style.display = 'block';
      } else {
        subcategoryGroup.style.display = 'none';
      }
    }
  }

  addScreenshotInput() {
    const container = document.getElementById('screenshotInputs');
    const rows = container.querySelectorAll('.screenshot-row');
    if (rows.length < 3) { // Max 6 screenshots (3 rows of 2)
      const row = document.createElement('div');
      row.className = 'screenshot-row';
      row.innerHTML = `
        <input type="text" class="screenshot-input" placeholder="Screenshot URL ${rows.length * 2 + 1}">
        <input type="text" class="screenshot-input" placeholder="Screenshot URL ${rows.length * 2 + 2}">
      `;
      container.insertBefore(row, document.getElementById('addScreenshotBtn'));
      if (rows.length === 2) {
        document.getElementById('addScreenshotBtn').style.display = 'none';
      }
    }
  }

  async addNewProduct(data) {
    // Get all screenshot URLs
    const screenshots = [];
    document.querySelectorAll('.screenshot-input').forEach(input => {
      if (input.value.trim()) {
        screenshots.push(input.value.trim());
      }
    });

    // Validate screenshots count
    if (screenshots.length < 2) {
      throw new Error('Please add at least 2 screenshots');
    }

    // Get YouTube video ID if URL is provided
    let videoId = '';
    if (data.video) {
      const url = new URL(data.video);
      if (url.hostname === 'www.youtube.com') {
        videoId = url.searchParams.get('v');
      } else if (url.hostname === 'youtu.be') {
        videoId = url.pathname.substring(1);
      }
    }

    // prepare product payload
    const payload = {
      name: data.name || '',
      description: data.description || '',
      price: Number(data.price) || 0,
      priceType: data.currency || 'USD',
      category: data.category || '',
      subcategory: data.subcategory || '',
      badge: data.badge || '',
      imageUrl: data.image || '',
      screenshots: screenshots,
      videoId: videoId || '',
      createdAt: serverTimestamp(),
      lastUpdated: serverTimestamp()
    };

    try {
      const ref = await addDoc(collection(db, 'products'), payload);
      // notify site loader via localStorage so public site reloads products
      try { localStorage.setItem('productsUpdated', String(Date.now())); } catch (e) { /* ignore */ }
      // reload products table in admin
      await this.loadProducts();
      return ref;
    } catch (err) {
      throw err;
    }
  }

  // Helper to map currency code to symbol
  getCurrencySymbol(code) {
    switch ((code || '').toUpperCase()) {
      case 'INR': return '₹';
      case 'EUR': return '€';
      case 'GBP': return '£';
      case 'USD':
      default: return '$';
    }
  }

  async updateExistingProduct(id, data) {
    try {
      // collect screenshots from modal if present
      const screenshots = [];
      document.querySelectorAll('.screenshot-input').forEach(input => {
        if (input.value.trim()) screenshots.push(input.value.trim());
      });

      const payload = {
        name: data.name || '',
        description: data.description || '',
        price: Number(data.price) || 0,
        priceType: data.currency || 'USD',
        category: data.category || '',
        subcategory: data.subcategory || '',
        badge: data.badge || '',
        imageUrl: data.image || '',
        screenshots: screenshots.length ? screenshots : undefined,
        videoId: data.video || '',
        lastUpdated: serverTimestamp()
      };

      // Remove undefined fields so updateDoc won't set them to undefined
      Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

      await updateDoc(doc(db, 'products', id), payload);
      try { localStorage.setItem('productsUpdated', String(Date.now())); } catch (e) {}
      await this.loadProducts();
    } catch (err) {
      console.error('updateExistingProduct error', err);
      throw err;
    }
  }

  showAddProductPermissionError() {
    // show helpful message with copy rules button
    const container = document.getElementById('productsContainer') || document.getElementById('productsList');
    if (container) {
      container.innerHTML = `<div class="empty-state">Failed to add product due to Firestore permissions. <button id="copyRulesBtn">Copy recommended rules</button></div>`;
      const btn = document.getElementById('copyRulesBtn');
      if (btn) btn.addEventListener('click', () => this.copyFirestoreRules());
    } else {
      this.showError('Permission denied: cannot add product');
    }
  }

  copyFirestoreRules() {
    const rules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow create: if request.auth != null && request.auth.uid == userId;
      allow read: if request.auth != null && request.auth.uid == userId;
      allow update: if request.auth != null && request.auth.uid == userId;
      allow delete: if false;
    }
    match /products/{doc} {
      allow read: if true;
      allow create, update, delete: if request.auth != null && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
  }
}`;
    navigator.clipboard.writeText(rules).then(() => this.showMessage('Firestore rules copied to clipboard', 'success')).catch(() => this.showError('Failed to copy rules'));
  }

  async editProduct(id) {
    try {
      const d = await getDoc(doc(db, 'products', id));
      if (!d.exists()) return this.showError('Product not found');
      const data = d.data();

      // Ensure modal exists
      if (!this._addProductModal) this.showAddProductModal();

      // mark editing id
      this._editingProductId = id;

      // fill fields
      const modal = this._addProductModal;
      modal.querySelector('#p_name').value = data.name || '';
      modal.querySelector('#p_price').value = data.price || 0;
      modal.querySelector('#p_currency').value = data.priceType || 'USD';
      modal.querySelector('#p_category').value = data.category || '';
      // update subcategories visibility
      this.updateSubcategories();
      modal.querySelector('#p_subcategory').value = data.subcategory || '';
      modal.querySelector('#p_badge').value = data.badge || '';
      modal.querySelector('#p_image').value = data.imageUrl || '';
      modal.querySelector('#p_video').value = data.videoId ? `https://youtu.be/${data.videoId}` : '';
      modal.querySelector('#p_description').value = data.description || '';

      // populate screenshots
      const ssContainer = modal.querySelector('#screenshotInputs');
      if (ssContainer) {
        // remove existing rows except first default
        const rows = ssContainer.querySelectorAll('.screenshot-row');
        rows.forEach(r => r.remove());
        const screenshots = data.screenshots || [];
        for (let i = 0; i < Math.max(2, screenshots.length); i += 2) {
          const row = document.createElement('div');
          row.className = 'screenshot-row';
          const v1 = screenshots[i] || '';
          const v2 = screenshots[i+1] || '';
          row.innerHTML = `<input type="text" class="screenshot-input" placeholder="Screenshot URL ${i+1}" value="${v1}"><input type="text" class="screenshot-input" placeholder="Screenshot URL ${i+2}" value="${v2}">`;
          ssContainer.insertBefore(row, ssContainer.querySelector('#addScreenshotBtn'));
        }
        const addBtn = ssContainer.querySelector('#addScreenshotBtn');
        if (ssContainer.querySelectorAll('.screenshot-row').length >= 3 && addBtn) addBtn.style.display = 'none';
      }

      // show modal
      modal.style.display = 'flex';
      setTimeout(() => modal.classList.add('active'), 10);
    } catch (err) {
      console.error('editProduct error', err);
      this.showError('Failed to edit product');
    }
  }

  async deleteProduct(id) {
    if (!confirm('Are you sure you want to delete this product?')) return;
    try {
      await deleteDoc(doc(db, 'products', id));
      this.showMessage('Product deleted', 'success');
      await this.loadProducts();
    } catch (err) {
      console.error('deleteProduct error', err);
      this.showError('Failed to delete product');
    }
  }

  // -------------------- Orders --------------------
  async loadOrders() {
    const container = document.getElementById('ordersList') || document.getElementById('ordersContainer');
    if (!container) return;
    try {
      // Get orders ordered by date
      const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      
      // Group orders by date
      const ordersByDate = {};
      snap.forEach(doc => {
        const order = doc.data();
        const date = order.createdAt?.toDate() || new Date();
        const dateKey = date.toISOString().split('T')[0];
        if (!ordersByDate[dateKey]) {
          ordersByDate[dateKey] = [];
        }
        ordersByDate[dateKey].push({ id: doc.id, ...order });
      });

      // Create orders view
      container.innerHTML = `
        <div class="orders-calendar">
          <div class="calendar-header">
            <button class="btn" onclick="this.prevMonth()">
              <i class="fas fa-chevron-left"></i>
            </button>
            <h3 id="currentMonth"></h3>
            <button class="btn" onclick="this.nextMonth()">
              <i class="fas fa-chevron-right"></i>
            </button>
          </div>
          <div class="calendar-body" id="ordersCalendar"></div>
        </div>
        <div class="orders-list">
          <div class="orders-header">
            <h3>Orders List</h3>
            <div class="orders-filter">
              <select id="orderStatusFilter">
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="processing">Processing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div class="orders-table-container">
            <table class="orders-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
      `;

      // Add styles if not already added
      if (!document.getElementById('ordersStyles')) {
        const style = document.createElement('style');
        style.id = 'ordersStyles';
        style.textContent = `
          .orders-calendar {
            background: white;
            border-radius: 8px;
            padding: 20px;
            margin-bottom: 20px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
          }
          .calendar-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 15px;
          }
          .orders-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 15px;
          }
          .orders-filter select {
            padding: 8px;
            border-radius: 4px;
            border: 1px solid #ddd;
          }
          .order-details {
            background: white;
            border-radius: 8px;
            padding: 20px;
            margin-top: 10px;
          }
          .order-items {
            margin-top: 15px;
            border-top: 1px solid #eee;
            padding-top: 15px;
          }
          .order-row {
            cursor: pointer;
            transition: background-color 0.2s;
          }
          .order-row:hover {
            background-color: #f8f9fa;
          }
          .order-details-view {
            display: none;
            padding: 20px;
            background: #f8f9fa;
            border-radius: 8px;
            margin: 10px 0;
          }
          .order-details-view.active {
            display: block;
          }
        `;
        document.head.appendChild(style);
      }

      // Create table structure
      const table = document.createElement('table');
      table.className = 'orders-table';
      table.innerHTML = `
        <thead>
          <tr>
            <th>Order ID</th>
            <th>Customer</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Date</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;

      const tbody = table.querySelector('tbody');

      // Check if we have orders
      if (snap.empty) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No orders found</td></tr>';
      } else {
        // Add each order to the table
        snap.forEach(s => {
          const o = s.data();
          const date = o.createdAt && typeof o.createdAt.toDate === 'function' ? o.createdAt.toDate() : new Date(o.createdAt || Date.now());
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${s.id}</td>
            <td>${o.customerName || ''}</td>
            <td>${this.getCurrencySymbol(o.priceType || 'USD')}${o.total || 0}</td>
            <td>${o.status || ''}</td>
            <td>${date.toLocaleDateString()}</td>
            <td>
              <button class="btn view-order" data-id="${s.id}">View</button>
              <button class="btn delete-order" data-id="${s.id}">Delete</button>
            </td>
          `;
          tbody.appendChild(tr);
        });
      }

      // Clear the container and add the table
      container.innerHTML = '';
      container.appendChild(table);
      this.addOrderEventListeners();
    } catch (err) {
      console.error('loadOrders error', err);
      this.showError('Failed to load orders');
    }
  }

  addOrderEventListeners() {
    document.querySelectorAll('.view-order').forEach(btn => btn.addEventListener('click', (e) => this.viewOrder(e.currentTarget.dataset.id)));
    document.querySelectorAll('.delete-order').forEach(btn => btn.addEventListener('click', (e) => this.deleteOrder(e.currentTarget.dataset.id)));
  }

  async viewOrder(id) {
    try {
      const d = await getDoc(doc(db, 'orders', id));
      if (!d.exists()) return this.showError('Order not found');
      console.log('view order', d.id, d.data());
    } catch (err) {
      console.error('viewOrder error', err);
      this.showError('Failed to load order');
    }
  }

  async deleteOrder(id) {
    if (!confirm('Are you sure you want to delete this order?')) return;
    try {
      await deleteDoc(doc(db, 'orders', id));
      this.showMessage('Order deleted', 'success');
      await this.loadOrders();
    } catch (err) {
      console.error('deleteOrder error', err);
      this.showError('Failed to delete order');
    }
  }

  // -------------------- Users --------------------
  async loadUsers() {
    const container = document.getElementById('usersList') || document.getElementById('usersContainer');
    if (!container) return;
    try {
      const snap = await getDocs(collection(db, 'users'));
      const table = document.createElement('table');
      table.className = 'users-table';
      table.innerHTML = `
        <thead>
          <tr><th>Name</th><th>Email</th><th>Role</th><th>Join Date</th><th>Actions</th></tr>
        </thead>
        <tbody></tbody>
      `;
      const tbody = table.querySelector('tbody');

      snap.forEach(s => {
        const u = s.data();
        const date = u.createdAt && typeof u.createdAt.toDate === 'function' ? u.createdAt.toDate() : new Date(u.createdAt || Date.now());
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${u.displayName || u.name || ''}</td>
          <td>${u.email || ''}</td>
          <td>${u.role || 'User'}</td>
          <td>${date.toLocaleDateString()}</td>
          <td>
            <button class="btn edit-user" data-id="${s.id}">Edit</button>
            <button class="btn delete-user" data-id="${s.id}">Delete</button>
          </td>
        `;
        tbody.appendChild(tr);
      });

      container.innerHTML = '';
      container.appendChild(table);
      this.addUserEventListeners();
    } catch (err) {
      console.error('loadUsers error', err);
      // Show helpful message in UI
      try {
        container.innerHTML = `<div class="empty-state">Failed to load users. Check Firestore rules or permissions. See console for details.</div>`;
      } catch (e) {
        this.showError('Failed to load users');
      }
    }
  }

  addUserEventListeners() {
    document.querySelectorAll('.edit-user').forEach(btn => btn.addEventListener('click', (e) => this.editUser(e.currentTarget.dataset.id)));
    document.querySelectorAll('.delete-user').forEach(btn => btn.addEventListener('click', (e) => this.deleteUser(e.currentTarget.dataset.id)));
  }

  async editUser(id) {
    try {
      const d = await getDoc(doc(db, 'users', id));
      if (!d.exists()) return this.showError('User not found');
      const data = d.data();

      // build a simple modal to change role
      const modalId = 'editUserModal';
      let modal = document.getElementById(modalId);
      if (!modal) {
        modal = document.createElement('div');
        modal.id = modalId;
        modal.className = 'modal';
        modal.style.display = 'flex';
        modal.innerHTML = `
          <div class="modal-content">
            <span class="close-btn">&times;</span>
            <h3>Edit User Role</h3>
            <p id="editUserInfo"></p>
            <div class="form-group">
              <label>Role</label>
              <select id="editUserRole">
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div style="margin-top:12px">
              <button id="saveUserRoleBtn" class="btn btn-primary">Save</button>
              <button id="cancelEditUser" class="btn">Cancel</button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('.close-btn').onclick = () => { modal.remove(); };
        modal.querySelector('#cancelEditUser').onclick = () => modal.remove();
      } else {
        modal.style.display = 'flex';
      }

      modal.querySelector('#editUserInfo').textContent = `${data.displayName || data.name || ''} — ${data.email || ''}`;
      modal.querySelector('#editUserRole').value = data.role || 'user';

      modal.querySelector('#saveUserRoleBtn').onclick = async () => {
        const newRole = modal.querySelector('#editUserRole').value;
        try {
          await updateDoc(doc(db, 'users', id), { role: newRole });
          this.showMessage('User role updated', 'success');
          modal.remove();
          await this.loadUsers();
        } catch (err) {
          console.error('Failed to update user role', err);
          this.showError('Failed to update user role');
        }
      };
    } catch (err) {
      console.error('editUser error', err);
      this.showError('Failed to edit user');
    }
  }

  async deleteUser(id) {
    if (!confirm('Are you sure you want to delete this user?')) return;
    try {
      await deleteDoc(doc(db, 'users', id));
      this.showMessage('User deleted', 'success');
      await this.loadUsers();
    } catch (err) {
      console.error('deleteUser error', err);
      this.showError('Failed to delete user');
    }
  }

  // -------------------- Settings --------------------
  async loadSettings() {
    try {
      const snap = await getDocs(collection(db, 'settings'));
      const el = document.getElementById('siteName');
      if (snap.empty) {
        // show placeholder 'Coming soon'
        const container = document.querySelector('.settings-container') || document.querySelector('#settings');
        if (container) container.innerHTML = '<div class="card">Coming soon</div>';
        if (el) el.value = '';
        return;
      }
      const s = snap.docs[0].data();
      if (el) el.value = s.siteName || '';
    } catch (err) {
      console.error('loadSettings error', err);
    }
  }

  // -------------------- UI helpers --------------------
  showMessage(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `adm-toast adm-toast-${type}`;
    toast.textContent = message;
    Object.assign(toast.style, { position: 'fixed', right: '20px', bottom: '20px', padding: '8px 12px', background: type === 'error' ? '#e74c3c' : '#2ecc71', color: '#fff', borderRadius: '4px', zIndex: 9999 });
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  showError(message) { this.showMessage(message, 'error'); }

  showFirestorePermissionBanner() {
    const main = document.querySelector('.main-content');
    if (!main) return;
    // Avoid duplicate banners
    if (document.getElementById('fsPermBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'fsPermBanner';
    banner.style.background = '#fff3f3';
    banner.style.border = '1px solid #f5c2c2';
    banner.style.padding = '12px';
    banner.style.marginBottom = '12px';
    banner.innerHTML = `<strong>Firestore permission error</strong> — your signed-in account cannot read some admin data. <button id="copyFsRulesBtn" class="btn">Copy suggested rules</button> <button id="dismissFsBanner" class="btn">Dismiss</button>`;
    main.prepend(banner);
    document.getElementById('copyFsRulesBtn')?.addEventListener('click', () => this.copyFirestoreRules());
    document.getElementById('dismissFsBanner')?.addEventListener('click', () => banner.remove());
  }
}

// Expose instance for HTML
window.adminDashboard = new AdminDashboard();
