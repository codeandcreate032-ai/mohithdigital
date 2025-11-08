// site-loader.js — Advanced data management with caching and offline support
import { db } from './firebase-config.js';
import { 
    collection, 
    getDocs, 
    doc, 
    onSnapshot,
    query,
    where,
    orderBy,
    limit
} from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-firestore.js';

// Product field mapping for consistency
const FIELD_MAPPING = {
    // Required fields
    title: ['title', 'name'],
    description: ['description', 'desc', 'shortDescription'],
    price: ['price', 'amount'],
    image: ['image', 'imageUrl', 'thumbnail'],
    category: ['category', 'productCategory'],
    
    // Optional fields
    subcategory: ['subcategory', 'subCategory'],
    badge: ['badge', 'tag'],
    priceType: ['priceType', 'currency'],
    screenshots: ['screenshots', 'images', 'gallery'],
    youtubeUrl: ['youtubeUrl', 'videoUrl', 'video'],
    features: ['features', 'bulletPoints'],
    longDescription: ['longDescription', 'fullDescription', 'detailedDescription'],
    version: ['version', 'productVersion'],
    rating: ['rating', 'stars'],
    status: ['status', 'state'],
    tags: ['tags', 'keywords']
};

// Cache configuration
const CACHE_VERSION = '1.0';
const CACHE_KEY = 'mohith_products_cache';
const CACHE_EXPIRY = 5 * 60 * 1000; // 5 minutes

// State management
let loadingPromise = null;
let lastUpdate = 0;
const subscribers = new Set();

// Event dispatcher for product updates
const productEvents = new EventTarget();

// Product update event types
const EVENTS = {
    PRODUCTS_LOADED: 'productsLoaded',
    PRODUCTS_ERROR: 'productsError',
    PRODUCT_UPDATED: 'productUpdated',
    CACHE_UPDATED: 'cacheUpdated'
};

// Product normalization helper
function getFieldValue(data, fieldKeys) {
    for (const key of fieldKeys) {
        if (data[key] !== undefined) return data[key];
    }
    return null;
}

// Product normalization function
function normalizeProduct(doc) {
    const data = doc.data();
    return {
        id: doc.id,
        title: getFieldValue(data, FIELD_MAPPING.title) || '',
        description: getFieldValue(data, FIELD_MAPPING.description) || '',
        price: parseFloat(getFieldValue(data, FIELD_MAPPING.price)) || 0,
        image: getFieldValue(data, FIELD_MAPPING.image) || '',
        category: getFieldValue(data, FIELD_MAPPING.category) || 'uncategorized',
        subcategory: getFieldValue(data, FIELD_MAPPING.subcategory) || '',
        badge: getFieldValue(data, FIELD_MAPPING.badge) || '',
        priceType: getFieldValue(data, FIELD_MAPPING.priceType) || 'USD',
        screenshots: (getFieldValue(data, FIELD_MAPPING.screenshots) || []).filter(url => url),
        youtubeUrl: getFieldValue(data, FIELD_MAPPING.youtubeUrl) || '',
        features: (getFieldValue(data, FIELD_MAPPING.features) || []).filter(f => f),
        longDescription: getFieldValue(data, FIELD_MAPPING.longDescription) || '',
        version: getFieldValue(data, FIELD_MAPPING.version) || '',
        rating: parseFloat(getFieldValue(data, FIELD_MAPPING.rating)) || 0,
        status: getFieldValue(data, FIELD_MAPPING.status) || 'active',
        tags: (getFieldValue(data, FIELD_MAPPING.tags) || []).filter(t => t),
        dateCreated: data.createdAt ? new Date(data.createdAt.toDate()) : new Date(),
        dateUpdated: data.updatedAt ? new Date(data.updatedAt.toDate()) : new Date(),
        searchTerms: generateSearchTerms(data)
    };
}

// Cache management
const cacheManager = {
    async get() {
        try {
            const cached = localStorage.getItem(CACHE_KEY);
            if (!cached) return null;

            const { version, timestamp, data } = JSON.parse(cached);
            if (version !== CACHE_VERSION || Date.now() - timestamp > CACHE_EXPIRY) {
                this.clear();
                return null;
            }

            return data;
        } catch (err) {
            console.warn('[site-loader] Cache read error:', err);
            return null;
        }
    },

    async set(data) {
        try {
            const cache = {
                version: CACHE_VERSION,
                timestamp: Date.now(),
                data
            };
            localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
            productEvents.dispatchEvent(new CustomEvent(EVENTS.CACHE_UPDATED));
        } catch (err) {
            console.warn('[site-loader] Cache write error:', err);
        }
    },

    clear() {
        localStorage.removeItem(CACHE_KEY);
    }
};

// Removed duplicate normalization function - using the one with field mapping above

// Helper functions
function normalizeCategory(cat) {
    if (!cat) return 'uncategorized';
    cat = String(cat).toLowerCase();
    
    // First try direct key match (case-insensitive)
    if (window.CATEGORIES) {
        const keys = Object.keys(window.CATEGORIES);
        const matchedKey = keys.find(k => k.toLowerCase() === cat);
        if (matchedKey) return matchedKey;

        // Then try matching against category names
        for (const k of keys) {
            const name = (window.CATEGORIES[k].name || '').toLowerCase();
            if (name === cat) return k;
        }
    }
    
    // Return original value if no match found, preserving original case
    return cat;
}

function generateSearchTerms(data) {
    const terms = new Set();
    const addTerm = (term) => {
        if (term && typeof term === 'string') {
            terms.add(term.toLowerCase());
        }
    };

    // Add terms from all possible field variants
    for (const field of ['title', 'description', 'category', 'subcategory']) {
        const value = getFieldValue(data, FIELD_MAPPING[field]);
        if (value) addTerm(value);
    }

    // Add all tags
    const tags = getFieldValue(data, FIELD_MAPPING.tags) || [];
    tags.forEach(addTerm);

    return Array.from(terms);
}

// Main loading function
async function loadSiteProducts() {
    // Prevent multiple simultaneous loads
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
        try {
            // Check cache first
            const cached = await cacheManager.get();
            if (cached) {
                window.products = cached;
                productEvents.dispatchEvent(new CustomEvent(EVENTS.PRODUCTS_LOADED, { detail: cached }));
            }

            // Load fresh data
            const snapshot = await getDocs(collection(db, 'products'));
            const list = [];
            snapshot.forEach(doc => {
                const product = normalizeProduct(doc);
                list.push(product);
            });

            // Update cache with fresh data
            await cacheManager.set(list);

            // Update global state
            window.products = list;
            lastUpdate = Date.now();

            // Notify subscribers
            productEvents.dispatchEvent(new CustomEvent(EVENTS.PRODUCTS_LOADED, { detail: list }));

            // Debug logging
            console.info(`[site-loader] loaded ${list.length} products from Firestore`);
            if (list.length > 0) console.debug('[site-loader] sample product:', list[0]);

            // Call display function if present
            if (typeof window.displayProducts === 'function') {
                try {
                    window.displayProducts('all');
                } catch (err) {
                    console.error('[site-loader] Display error:', err);
                }
            }

            return list;
        } catch (err) {
            productEvents.dispatchEvent(new CustomEvent(EVENTS.PRODUCTS_ERROR, { detail: err }));
            console.error('[site-loader] Load error:', err);
            throw err;
        } finally {
            loadingPromise = null;
        }
    })();

    return loadingPromise;
}

// Subscription management
function subscribe(callback) {
    subscribers.add(callback);
    return () => subscribers.delete(callback);
}

// Search functions
async function searchProducts(query, filters = {}) {
    const products = await loadSiteProducts();
    return products.filter(p => {
        // Basic text search
        if (query) {
            const searchText = query.toLowerCase();
            const matches = p.searchTerms.some(term => term.includes(searchText));
            if (!matches) return false;
        }

        // Apply filters
        if (filters.category && p.category !== filters.category) return false;
        if (filters.minPrice && p.price < filters.minPrice) return false;
        if (filters.maxPrice && p.price > filters.maxPrice) return false;
        if (filters.status && p.status !== filters.status) return false;

        return true;
    });
}

// Real-time updates
let unsubscribeRealtime = null;

function startRealtimeUpdates() {
    if (unsubscribeRealtime) return;

    const q = query(collection(db, 'products'), where('status', '==', 'active'));
    unsubscribeRealtime = onSnapshot(q, (snapshot) => {
        snapshot.docChanges().forEach(change => {
            if (change.type === 'added' || change.type === 'modified') {
                const product = normalizeProduct(change.doc);
                productEvents.dispatchEvent(new CustomEvent(EVENTS.PRODUCT_UPDATED, {
                    detail: { type: change.type, product }
                }));
            }
        });
    });
}

function stopRealtimeUpdates() {
    if (unsubscribeRealtime) {
        unsubscribeRealtime();
        unsubscribeRealtime = null;
    }
}

// Event listeners
window.addEventListener('storage', (e) => {
    if (e.key === 'productsUpdated') {
        loadSiteProducts();
    }
});

// Initialize
loadSiteProducts().catch(console.error);
startRealtimeUpdates();

// Exports
export { 
    loadSiteProducts,
    searchProducts,
    subscribe,
    EVENTS,
    startRealtimeUpdates,
    stopRealtimeUpdates
};