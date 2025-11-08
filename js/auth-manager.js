import { signUp, signIn, signInWithGoogle } from './firebase-config.js';

class AuthManager {
    constructor() {
        this.modal = document.getElementById('authModal');
        this.accountIcon = document.getElementById('accountIcon');
        this.loginForm = document.getElementById('loginForm');
        this.signupForm = document.getElementById('signupForm');
        this.loginLoading = document.getElementById('loginLoading');
        this.signupLoading = document.getElementById('signupLoading');

        this.initialize();
    }

    initialize() {
        // Account icon click handler
        this.accountIcon.addEventListener('click', () => this.openAuthModal());

        // Close modal when clicking outside
        this.modal.addEventListener('click', (e) => {
            if (e.target === this.modal) {
                this.closeAuthModal();
            }
        });

        // Tab switching
        document.querySelectorAll('.auth-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
        });

        // Form submissions
        this.loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        this.signupForm.addEventListener('submit', (e) => this.handleSignup(e));

        // Google sign-in
        document.getElementById('loginWithGoogle').addEventListener('click', () => this.handleGoogleSignIn('login'));
        document.getElementById('signupWithGoogle').addEventListener('click', () => this.handleGoogleSignIn('signup'));
    }

    openAuthModal() {
        this.modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        setTimeout(() => this.modal.classList.add('active'), 10);
    }

    closeAuthModal() {
        this.modal.classList.remove('active');
        document.body.style.overflow = 'auto';
        this.clearMessages();
        setTimeout(() => {
            this.modal.style.display = 'none';
            this.loginForm.reset();
            this.signupForm.reset();
        }, 300);
    }

    switchTab(tab) {
        // Update tab buttons
        document.querySelectorAll('.auth-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tab);
        });

        // Update form visibility
        this.loginForm.classList.toggle('active', tab === 'login');
        this.signupForm.classList.toggle('active', tab === 'signup');

        // Clear messages
        this.clearMessages();
    }

    clearMessages() {
        document.getElementById('loginMessage').className = 'auth-message';
        document.getElementById('loginMessage').textContent = '';
        document.getElementById('signupMessage').className = 'auth-message';
        document.getElementById('signupMessage').textContent = '';
    }

    showMessage(formType, message, type) {
        const messageElement = document.getElementById(`${formType}Message`);
        messageElement.textContent = message;
        messageElement.className = `auth-message ${type}`;
    }

    // Show HTML message (used for firestore warnings with links)
    showRichMessage(formType, html, type) {
        const messageElement = document.getElementById(`${formType}Message`);
        messageElement.innerHTML = html;
        messageElement.className = `auth-message ${type}`;
    }

    async handleLogin(e) {
        e.preventDefault();
        
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        
        try {
            this.loginLoading.classList.add('active');
            const result = await signIn(email, password);
            
            if (result.success) {
                this.showMessage('login', 'Login successful!', 'success');
                // If Firestore read failed or userData is missing, show a helpful warning
                if (result.warning || !result.userData) {
                    const html = `Profile not found in database. An admin needs to create your user document or update Firestore rules. <button class="auth-btn" id="copyRulesBtn">Copy rules</button>`;
                    this.showRichMessage('login', html, 'error');
                    const btn = document.getElementById('copyRulesBtn');
                    if (btn) btn.addEventListener('click', () => this.copyFirestoreRules());
                }
                this.handleSuccessfulAuth(result.user, result.userData);
            } else {
                this.showMessage('login', result.error, 'error');
            }
        } catch (error) {
            this.showMessage('login', 'Login failed. Please try again.', 'error');
        } finally {
            this.loginLoading.classList.remove('active');
        }
    }

    async handleSignup(e) {
        e.preventDefault();
        
        const name = document.getElementById('signupName').value;
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('signupConfirmPassword').value;

        if (password !== confirmPassword) {
            this.showMessage('signup', 'Passwords do not match', 'error');
            return;
        }

        try {
            this.signupLoading.classList.add('active');
            const result = await signUp(email, password, name);
            
            if (result.success) {
                // If Firestore write failed, show a warning so admin can fix rules
                if (result.warning) {
                    const html = `Account created, but profile could not be written to Firestore. Ask an admin to enable creating <code>users/{uid}</code> documents or <button class="auth-btn" id="copyRulesBtn">Copy rules</button>`;
                    this.showRichMessage('signup', html, 'error');
                    const btn = document.getElementById('copyRulesBtn');
                    if (btn) btn.addEventListener('click', () => this.copyFirestoreRules());
                } else {
                    this.showMessage('signup', 'Account created successfully! Please log in.', 'success');
                    setTimeout(() => this.switchTab('login'), 2000);
                }
            } else {
                this.showMessage('signup', result.error, 'error');
            }
        } catch (error) {
            this.showMessage('signup', 'Signup failed. Please try again.', 'error');
        } finally {
            this.signupLoading.classList.remove('active');
        }
    }

    async handleGoogleSignIn(formType) {
        try {
            const loadingEl = document.getElementById(`${formType}Loading`);
            loadingEl.classList.add('active');
            
            const result = await signInWithGoogle();
            if (result.success) {
                this.showMessage(formType, 'Login successful!', 'success');
                if (result.warning || !result.userData) {
                    const html = `Profile not found in database. An admin needs to create your user document or update Firestore rules. <button class="auth-btn" id="copyRulesBtn">Copy rules</button>`;
                    this.showRichMessage(formType, html, 'error');
                    const btn = document.getElementById('copyRulesBtn');
                    if (btn) btn.addEventListener('click', () => this.copyFirestoreRules());
                }
                this.handleSuccessfulAuth(result.user, result.userData);
            } else {
                this.showMessage(formType, result.error, 'error');
            }
        } catch (error) {
            this.showMessage(formType, 'Google sign-in failed. Please try again.', 'error');
        } finally {
            document.getElementById(`${formType}Loading`).classList.remove('active');
        }
    }

    handleSuccessfulAuth(user, userData) {
        // Update account icon to show user is logged in
        this.accountIcon.innerHTML = `<img src="${user.photoURL || 'https://www.gravatar.com/avatar/?d=mp'}" alt="${user.displayName || 'User'}" class="user-avatar">`;
        
        // Close modal after short delay
        setTimeout(() => {
            this.closeAuthModal();
            // Refresh the page or update UI as needed
            window.location.reload();
        }, 1500);
    }

        // Copy recommended Firestore rules to clipboard
        copyFirestoreRules() {
                const rules = `rules_version = '2';
service cloud.firestore {
    match /databases/{database}/documents {
        match /users/{userId} {
            allow create: if request.auth != null && request.auth.uid == userId;
            allow read:   if request.auth != null && request.auth.uid == userId;
            allow update: if request.auth != null && request.auth.uid == userId;
            allow delete: if false;
        }
        match /products/{doc} {
            allow read: if true;
        }
    }
}`;
                navigator.clipboard.writeText(rules).then(() => {
                        alert('Firestore rules copied to clipboard. Paste them into the Firebase Console → Firestore → Rules.');
                }).catch(() => {
                        alert('Could not copy to clipboard. Please copy the rules manually.');
                });
        }
}

// Initialize auth manager
document.addEventListener('DOMContentLoaded', () => {
    window.authManager = new AuthManager();
});

// Export for global access
export function openAuthModal() {
    window.authManager?.openAuthModal();
}

export function switchAuthTab(tab) {
    window.authManager?.switchTab(tab);
}

export function closeAuthModal() {
    window.authManager?.closeAuthModal();
}