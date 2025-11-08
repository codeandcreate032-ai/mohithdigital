// products.js - Enhanced product management
import { db, collection, query, orderBy, getDocs, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from '../js/firebase-config.js';
// Product validation schema
const PRODUCT_SCHEMA = {
    required: ['title', 'description', 'price', 'category'],
    fields: {
        title: { type: 'string', minLength: 3, maxLength: 100 },
        description: { type: 'string', minLength: 10, maxLength: 500 },
        longDescription: { type: 'string', maxLength: 2000 },
        price: { type: 'number', min: 0 },
        category: { type: 'string', enum: Object.keys(CATEGORIES) },
        subcategory: { type: 'string' },
        image: { type: 'string', format: 'url' },
        screenshots: { type: 'array', items: { type: 'string', format: 'url' } },
        youtubeUrl: { type: 'string', format: 'url' },
        features: { type: 'array', items: { type: 'string' } },
        version: { type: 'string' },
        rating: { type: 'number', min: 0, max: 5 },
        tags: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: ['active', 'draft', 'archived'] }
    }
};

const CATEGORIES = {
    ppt: {
        name: "PowerPoint",
        subcategories: []
    },
  web: {
    name: "Web Design",
    subcategories: [
      "ecommerce",
      "portfolio",
      "education",
      "business",
      "blog",
      "preloader",
      "login"
    ]
  },
  logo: {
    name: "Logos",
    subcategories: []
  },
  ui: {
    name: "UI Kits",
    subcategories: []
  },
  mobile: {
    name: "Mobile Apps",
    subcategories: []
  },
  docs: {
    name: "Documentation",
    subcategories: []
  },
  video: {
    name: "Video Templates",
    subcategories: []
  },
  social: {
    name: "Social Media",
    subcategories: []
  },
  cards: {
    name: "Cards",
    subcategories: []
  },
  invitations: {
    name: "Invitations",
    subcategories: []
  },
  pamphlets: {
    name: "Pamphlets",
    subcategories: []
  }
};

export class ProductManager {
  constructor() {
    this.products = [];
    this.currentFilter = {
      category: 'all',
      subcategory: '',
      status: 'all',
      search: ''
    };
  }

  async loadProducts() {
    try {
      const snap = await getDocs(
        query(collection(db, 'products'), orderBy('createdAt', 'desc'))
      );
      
      this.products = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      this.renderProducts();
    } catch (err) {
      console.error('Error loading products:', err);
      throw err;
    }
  }

  validateProduct(data) {
    const errors = [];

    // Required fields validation
    if (!data.title?.trim() || data.title.length < 3) 
        errors.push('Product title must be at least 3 characters');
    if (!data.description?.trim() || data.description.length < 10) 
        errors.push('Product description must be at least 10 characters');
    if (!data.price || data.price <= 0) 
        errors.push('Valid price is required');
    if (!data.category) 
        errors.push('Category is required');
    if (!data.image?.trim() || !this.validateUrl(data.image)) 
        errors.push('Valid main image URL is required');
    
    // Validate screenshots
    const screenshots = data.screenshots?.filter(url => url.trim()) || [];
    if (screenshots.length > 0) {
        screenshots.forEach((url, index) => {
            if (!this.validateUrl(url)) {
                errors.push(`Invalid URL for screenshot ${index + 1}`);
            }
        });
    }

    // Validate YouTube URL
    if (data.youtubeUrl && !this.validateYouTubeUrl(data.youtubeUrl)) {
        errors.push('Invalid YouTube video URL format');
    }

    // Validate optional fields
    if (data.longDescription && data.longDescription.length > 2000) {
        errors.push('Long description must not exceed 2000 characters');
    }

    if (data.features) {
        if (!Array.isArray(data.features)) {
            errors.push('Features must be an array');
        } else if (data.features.length > 10) {
            errors.push('Maximum 10 features allowed');
        }
    }

    if (data.rating !== undefined && (data.rating < 0 || data.rating > 5)) {
        errors.push('Rating must be between 0 and 5');
    }

    if (data.tags && Array.isArray(data.tags) && data.tags.length > 15) {
        errors.push('Maximum 15 tags allowed');
    }

    return errors;
  }

  validateUrl(url) {
    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
  }

  validateYouTubeUrl(url) {
    if (!url) return '';
    try {
        const videoUrl = new URL(url);
        let videoId = '';
        
        if (videoUrl.hostname === 'www.youtube.com' || videoUrl.hostname === 'youtube.com') {
            videoId = videoUrl.searchParams.get('v');
        } else if (videoUrl.hostname === 'youtu.be') {
            videoId = videoUrl.pathname.substring(1);
        }
        
        return videoId || '';
    } catch (err) {
        return '';
    }
  }

  initializeFormListeners() {
    // Tab navigation
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab, .tab-content').forEach(el => el.classList.remove('active'));
            tab.classList.add('active');
            document.querySelector(`.tab-content[data-tab="${tab.dataset.tab}"]`).classList.add('active');
        });
    });

    // Image preview
    document.getElementById('image').addEventListener('change', (e) => {
        const preview = document.getElementById('mainImagePreview');
        const url = e.target.value;
        preview.innerHTML = url ? `<img src="${url}" alt="Main product image">` : '';
    });

    // YouTube preview
    document.getElementById('youtubeUrl').addEventListener('change', (e) => {
        const preview = document.getElementById('videoPreview');
        const videoId = this.validateYouTubeUrl(e.target.value);
        preview.innerHTML = videoId ? `
            <iframe src="https://www.youtube.com/embed/${videoId}"
                    frameborder="0" 
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                    allowfullscreen></iframe>
        ` : '';
    });
  }

  // Features management
  addFeature() {
    const list = document.getElementById('featuresList');
    const index = list.querySelectorAll('.feature-item').length;
    const feature = document.createElement('div');
    feature.className = 'feature-item';
    feature.innerHTML = `
        <input type="text" onchange="updateFeature(${index}, this.value)">
        <button type="button" onclick="removeFeature(${index})">×</button>
    `;
    list.insertBefore(feature, list.lastElementChild);
  }

  removeFeature(index) {
    const features = document.querySelectorAll('.feature-item');
    if (features[index]) {
        features[index].remove();
    }
  }

  // Screenshots management
  addScreenshot() {
    const container = document.getElementById('screenshotsContainer');
    const dialog = document.createElement('dialog');
    dialog.innerHTML = `
        <form method="dialog" class="screenshot-form">
            <h3>Add Screenshot</h3>
            <input type="url" id="newScreenshot" placeholder="Enter image URL" required>
            <div class="preview"></div>
            <div class="actions">
                <button type="submit">Add</button>
                <button type="button" onclick="this.closest('dialog').close()">Cancel</button>
            </div>
        </form>
    `;
    document.body.appendChild(dialog);
    dialog.showModal();

    const input = dialog.querySelector('#newScreenshot');
    const preview = dialog.querySelector('.preview');
    input.addEventListener('change', () => {
        preview.innerHTML = input.value ? `<img src="${input.value}" alt="Screenshot preview">` : '';
    });

    dialog.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const url = input.value;
        if (this.validateUrl(url)) {
            const screenshots = container.querySelectorAll('.screenshot-item');
            if (screenshots.length >= 6) {
                this.showMessage('Maximum 6 screenshots allowed', 'error');
                return;
            }

            const item = document.createElement('div');
            item.className = 'screenshot-item';
            item.innerHTML = `
                <img src="${url}" alt="Screenshot">
                <button type="button" onclick="this.parentElement.remove()">×</button>
            `;
            container.insertBefore(item, container.lastElementChild);
            dialog.close();
        }
    });
  }

  async addProduct(data) {
    const errors = this.validateProduct(data);
    if (errors.length > 0) {
      throw new Error(errors.join('\n'));
    }

    const videoId = this.validateYouTubeUrl(data.youtubeUrl);
    const screenshots = (data.screenshots || []).filter(url => url.trim());
    const features = (data.features || []).filter(f => f.trim());
    const tags = (data.tags || []).filter(t => t.trim());

    const payload = {
      title: data.title.trim(),
      description: data.description?.trim() || '',
      longDescription: data.longDescription?.trim() || '',
      price: Number(data.price),
      priceType: data.priceType || 'USD',
      category: data.category,
      subcategory: data.subcategory || '',
      badge: data.badge || '',
      image: data.image.trim(),
      screenshots: screenshots,
      youtubeUrl: data.youtubeUrl || '',
      features: features,
      version: data.version || '',
      rating: parseFloat(data.rating) || 0,
      tags: tags,
      status: data.status || 'active',
      createdAt: serverTimestamp(),
      lastUpdated: serverTimestamp()
    };

    try {
      const docRef = await addDoc(collection(db, 'products'), payload);
      this.showMessage('Product added successfully!', 'success');
      return docRef.id;
    } catch (err) {
      console.error('Error adding product:', err);
      throw err;
    }
  }

  async updateProduct(id, data) {
    const errors = this.validateProduct(data);
    if (errors.length > 0) {
      throw new Error(errors.join('\n'));
    }

    const videoId = this.validateYouTubeUrl(data.video);
    const screenshots = data.screenshots.filter(url => url.trim());

    const payload = {
      name: data.name.trim(),
      description: data.description?.trim() || '',
      price: Number(data.price),
      priceType: data.currency || 'USD',
      category: data.category,
      subcategory: data.subcategory || '',
      badge: data.badge || '',
      imageUrl: data.image.trim(),
      screenshots: screenshots,
      videoId: videoId,
      lastUpdated: serverTimestamp()
    };

    try {
      await updateDoc(doc(db, 'products', id), payload);
      this.showMessage('Product updated successfully!', 'success');
    } catch (err) {
      console.error('Error updating product:', err);
      throw err;
    }
  }

  async deleteProduct(id) {
    try {
      await deleteDoc(doc(db, 'products', id));
      this.showMessage('Product deleted successfully!', 'success');
    } catch (err) {
      console.error('Error deleting product:', err);
      throw err;
    }
  }

  renderProductCard(product) {
    return `
      <div class="product-card" data-id="${product.id}">
        <div class="product-image-container">
          ${product.badge ? `<span class="product-badge badge-${product.badge.toLowerCase()}">${product.badge}</span>` : ''}
          <img src="${product.imageUrl}" alt="${product.name}" class="product-image">
          ${product.videoId ? '<div class="video-indicator"><i class="fas fa-play-circle"></i></div>' : ''}
        </div>
        <div class="product-info">
          <h3 class="product-title">${product.name}</h3>
          <div class="product-meta">
            <span class="product-category">${CATEGORIES[product.category]?.name || product.category}</span>
            ${product.subcategory ? `<span class="product-subcategory">${product.subcategory}</span>` : ''}
          </div>
          <div class="product-price">
            <span class="currency">${product.priceType === 'INR' ? '₹' : '$'}</span>
            <span class="amount">${product.price.toFixed(2)}</span>
          </div>
          <div class="product-actions">
            <button class="btn btn-icon" onclick="editProduct('${product.id}')">
              <i class="fas fa-edit"></i>
            </button>
            <button class="btn btn-icon" onclick="deleteProduct('${product.id}')">
              <i class="fas fa-trash"></i>
            </button>
            <button class="btn btn-icon" onclick="previewProduct('${product.id}')">
              <i class="fas fa-eye"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  renderProducts() {
    const container = document.getElementById('productsGrid');
    if (!container) return;

    let filteredProducts = this.products;

    // Apply filters
    if (this.currentFilter.category !== 'all') {
      filteredProducts = filteredProducts.filter(p => p.category === this.currentFilter.category);
    }
    
    if (this.currentFilter.subcategory) {
      filteredProducts = filteredProducts.filter(p => p.subcategory === this.currentFilter.subcategory);
    }

    if (this.currentFilter.search) {
      const search = this.currentFilter.search.toLowerCase();
      filteredProducts = filteredProducts.filter(p => 
        p.name.toLowerCase().includes(search) ||
        p.description.toLowerCase().includes(search) ||
        p.category.toLowerCase().includes(search) ||
        p.subcategory?.toLowerCase().includes(search)
      );
    }

    container.innerHTML = filteredProducts.length > 0
      ? filteredProducts.map(p => this.renderProductCard(p)).join('')
      : '<div class="empty-state">No products found</div>';
  }

  showMessage(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }
}