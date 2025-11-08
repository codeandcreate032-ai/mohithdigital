// product-manager.js - Centralized product data management
import { db, doc, getDoc, storage } from './firebase-config.js';
import { getDownloadURL, ref } from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-storage.js';

// Get product by ID using cache or direct fetch
export async function getProductById(productId) {
    if (!productId) return null;

    try {
        // Prefer a direct single-document fetch (faster than loading all products)
        try {
            const productDoc = await getDoc(doc(db, 'products', productId));
            if (productDoc && productDoc.exists()) {
                    const raw = { id: productDoc.id, ...productDoc.data() };
                    const normalized = normalizeProductData(raw);
                    // Resolve storage-backed images to usable download URLs.
                    // Cases handled:
                    //  - gs://bucket/path
                    //  - plain storage path like 'images/foo.png'
                    //  - storage REST URLs like 'https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<encodedPath>'
                    if (normalized.image) {
                        try {
                            let img = String(normalized.image).trim();

                            // If it's a storage REST URL (may not include token), extract the object path and resolve
                            const storageRestHostRe = /(?:firebasestorage|storage)\.googleapis\.com/i;
                            if (storageRestHostRe.test(img)) {
                                try {
                                    const u = new URL(img);
                                    // pathname is like /v0/b/<bucket>/o/<encodedPath>
                                    const match = u.pathname.match(/\/o\/(.+)$/);
                                    if (match && match[1]) {
                                        const decoded = decodeURIComponent(match[1]);
                                        const storageRef = ref(storage, decoded);
                                        const url = await getDownloadURL(storageRef);
                                        normalized.image = url;
                                    }
                                } catch (inner) {
                                    console.warn('Failed to parse storage REST URL, will attempt other resolutions', inner);
                                }
                            }

                            // If it's not an http(s) URL (e.g. 'gs://...' or 'images/...'), resolve via storage ref
                            if (!/^https?:\/\//i.test(img) || img.startsWith('gs://')) {
                                try {
                                    let path = img;
                                    if (path.startsWith('gs://')) {
                                        // gs://bucket/path -> remove bucket
                                        const parts = path.replace('gs://', '').split('/');
                                        parts.shift();
                                        path = parts.join('/');
                                    }
                                    const storageRef = ref(storage, path);
                                    const url = await getDownloadURL(storageRef);
                                    normalized.image = url;
                                } catch (e) {
                                    console.warn('Could not resolve storage image URL, leaving as-is:', e);
                                }
                            }
                        } catch (e) {
                            console.warn('Could not normalize image path:', e);
                        }
                    }

                    return normalized;
                }
        } catch (err) {
            // If direct fetch fails (network/rules), fall back to cached list
            console.warn('Direct getDoc failed, falling back to site cache:', err);
        }

        // Fallback: try loading site-loader dynamically and use its cache (only when needed)
        let products = [];
        try {
            const module = await import('./site-loader.js');
            if (module && typeof module.loadSiteProducts === 'function') {
                products = await module.loadSiteProducts();
            }
        } catch (err) {
            console.warn('Failed to import site-loader for fallback cache:', err);
        }
        const product = products.find(p => p.id === productId);
        if (product) return product;

        return null;
    } catch (error) {
        console.error('Error getting product:', error);
        throw new Error('Failed to load product');
    }
}

// Get related products by category
export async function getRelatedProducts(product, limit = 4) {
    if (!product?.category) return [];

    try {
        const products = await loadSiteProducts();
        return products
            .filter(p => 
                p.category === product.category && 
                p.id !== product.id && 
                p.status === 'active')
            .slice(0, limit);
    } catch (error) {
        console.error('Error getting related products:', error);
        return [];
    }
}

// Normalize product data
export function normalizeProductData(product) {
    if (!product) return null;
    
    return {
        ...product,
        title: product.title || '',
        description: product.description || '',
    // Use an existing placeholder from the repo if no image provided
    image: product.image || 'images/mohith2.png',
        screenshots: (product.screenshots || []).filter(url => url && url.trim()),
        features: (product.features || []).filter(f => f && f.trim()),
        category: (product.category || 'uncategorized').toLowerCase(),
        subcategory: product.subcategory || '',
        price: parseFloat(product.price) || 0,
        priceType: product.priceType || 'USD',
        youtubeUrl: product.youtubeUrl?.trim() || '',
        status: product.status || 'active',
        badge: product.badge || '',
        longDescription: product.longDescription || '',
        version: product.version || '',
        rating: parseFloat(product.rating) || 0,
        tags: Array.isArray(product.tags) ? product.tags.filter(t => t) : []
    };
}

// Get YouTube video ID from URL
export function getYoutubeId(url) {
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
    } catch {
        return '';
    }
}

// Get currency symbol for price display
export function getCurrencySymbol(code) {
    switch ((code || '').toUpperCase()) {
        case 'INR': return '₹';
        case 'EUR': return '€';
        case 'GBP': return '£';
        case 'USD':
        default: return '$';
    }
}