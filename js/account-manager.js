import { auth, db, updateUserProfile, getUserProfile } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js';

class AccountManager {
    constructor() {
        this.accountIcon = document.getElementById('accountIcon');
        this.authModal = document.getElementById('authModal');
        this.accountModal = this.createAccountModal();
        this.accountPopover = this.createAccountPopover();
        document.body.appendChild(this.accountModal);
        document.body.appendChild(this.accountPopover);
        
        this.initialize();
    }

    initialize() {
        if (!this.accountIcon) {
            console.warn('accountIcon element not found');
            return;
        }
        // Listen for auth state changes
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                // User is signed in
                const userProfile = await this.getUserProfile(user.uid);
                if (userProfile?.role === 'admin') {
                    // Admin: navigate to admin dashboard
                    this.accountIcon.onclick = () => window.location.href = 'Admin/dashboard.html';
                } else {
                    // Non-admin: show compact popover with name/email
                    this.accountIcon.onclick = (e) => this.togglePopover(e, user, userProfile);
                }
            } else {
                // User is signed out
                this.accountIcon.onclick = () => {
                    const authManager = window.authManager;
                    if (authManager) {
                        authManager.openAuthModal();
                    }
                };
            }
        });
    }

    // ---------------- popover ----------------
    createAccountPopover() {
        const pop = document.createElement('div');
        pop.id = 'accountPopover';
        pop.className = 'account-popover';
        pop.style.position = 'absolute';
        pop.style.minWidth = '220px';
        pop.style.padding = '10px';
        pop.style.background = '#fff';
        pop.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
        pop.style.borderRadius = '8px';
        pop.style.display = 'none';
        pop.style.zIndex = 99999;
        pop.innerHTML = `
            <div id="popoverContent">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
                    <div style="width:40px;height:40px;border-radius:50%;background:#ddd;display:flex;align-items:center;justify-content:center;"> <i class="fas fa-user"></i></div>
                    <div>
                        <div id="popoverName" style="font-weight:600"></div>
                        <div id="popoverEmail" style="font-size:12px;color:#555"></div>
                    </div>
                </div>
                <div style="display:flex;gap:8px;justify-content:space-between;margin-top:8px;">
                    <button id="popoverManage" class="btn">Manage</button>
                    <button id="popoverSignOut" class="btn btn-logout">Sign Out</button>
                </div>
            </div>
        `;

        // Close when clicking outside
        document.addEventListener('click', (e) => {
            if (!pop.contains(e.target) && e.target !== this.accountIcon) {
                pop.style.display = 'none';
            }
        });

        pop.querySelector('#popoverManage').addEventListener('click', () => {
            pop.style.display = 'none';
            this.openAccountModal(auth.currentUser, null);
        });
        pop.querySelector('#popoverSignOut').addEventListener('click', () => {
            this.handleSignOut();
        });

        return pop;
    }

    togglePopover(e, user, profile) {
        const pop = this.accountPopover;
        const rect = this.accountIcon.getBoundingClientRect();
        pop.style.top = (rect.bottom + window.scrollY + 8) + 'px';
        pop.style.left = (rect.right + window.scrollX - pop.offsetWidth) + 'px';
        pop.querySelector('#popoverName').textContent = profile?.displayName || user.displayName || 'User';
        pop.querySelector('#popoverEmail').textContent = user.email || profile?.email || '';
        pop.style.display = pop.style.display === 'block' ? 'none' : 'block';
    }

    createAccountModal() {
        const modal = document.createElement('div');
        modal.id = 'accountModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content account-modal">
                <span class="close-btn">&times;</span>
                <div class="profile-header">
                    <h2>My Account</h2>
                    <button id="signOutBtn" class="btn btn-outline">Sign Out</button>
                </div>
                <div class="profile-section">
                    <div class="profile-info">
                        <h3>Profile Information</h3>
                        <form id="profileForm">
                            <div class="form-group">
                                <label for="displayName">Name</label>
                                <input type="text" id="displayName" name="displayName" required>
                            </div>
                            <div class="form-group">
                                <label for="email">Email</label>
                                <input type="email" id="email" name="email" readonly>
                            </div>
                            <div class="form-group">
                                <label for="phone">Phone</label>
                                <input type="tel" id="phone" name="phone" pattern="[0-9]{10}">
                            </div>
                            <div class="form-group">
                                <label for="address">Address</label>
                                <textarea id="address" name="address" rows="3"></textarea>
                            </div>
                            <button type="submit" class="btn btn-primary">Update Profile</button>
                        </form>
                    </div>
                    <div class="activity-section">
                        <h3>Recent Activity</h3>
                        <div id="recentActivity" class="activity-list">
                            <!-- Activity items will be populated here -->
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Add event listeners
        modal.querySelector('.close-btn').onclick = () => this.closeAccountModal();
        modal.onclick = (e) => {
            if (e.target === modal) {
                this.closeAccountModal();
            }
        };

        modal.querySelector('#signOutBtn').onclick = () => this.handleSignOut();
        modal.querySelector('#profileForm').onsubmit = (e) => this.handleProfileUpdate(e);

        return modal;
    }

    async getUserProfile(uid) {
        try {
            const userDoc = await getDoc(doc(db, 'users', uid));
            return userDoc.exists() ? userDoc.data() : null;
        } catch (error) {
            console.error('Error fetching user profile:', error);
            return null;
        }
    }

    async openAccountModal(user, profile) {
        const modal = this.accountModal;
        
        // Populate form fields
        modal.querySelector('#displayName').value = profile?.displayName || user.displayName || '';
        modal.querySelector('#email').value = user.email || '';
        modal.querySelector('#phone').value = profile?.phone || '';
        modal.querySelector('#address').value = profile?.address || '';

        // Show modal
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        setTimeout(() => modal.classList.add('active'), 10);

        // Load recent activity
        this.loadRecentActivity(user.uid);
    }

    closeAccountModal() {
        this.accountModal.classList.remove('active');
        document.body.style.overflow = 'auto';
        setTimeout(() => {
            this.accountModal.style.display = 'none';
        }, 300);
    }

    async handleProfileUpdate(e) {
        e.preventDefault();
        const form = e.target;
        const user = auth.currentUser;

        if (!user) return;

        const profileData = {
            displayName: form.displayName.value,
            phone: form.phone.value,
            address: form.address.value,
            updatedAt: new Date().toISOString()
        };

        try {
            await updateUserProfile(user.uid, profileData);
            this.showMessage('Profile updated successfully!', 'success');
        } catch (error) {
            console.error('Error updating profile:', error);
            this.showMessage('Failed to update profile. Please try again.', 'error');
        }
    }

    async handleSignOut() {
        try {
            await auth.signOut();
            this.closeAccountModal();
            window.location.reload();
        } catch (error) {
            console.error('Error signing out:', error);
        }
    }

    async loadRecentActivity(uid) {
        const activityList = this.accountModal.querySelector('#recentActivity');
        activityList.innerHTML = '<p class="loading">Loading activity...</p>';

        try {
            // Here you can load orders, comments, or other user activity
            const activities = await this.getRecentActivities(uid);
            if (activities.length === 0) {
                activityList.innerHTML = '<p class="no-activity">No recent activity</p>';
                return;
            }

            activityList.innerHTML = activities.map(activity => `
                <div class="activity-item">
                    <span class="activity-date">${new Date(activity.date).toLocaleDateString()}</span>
                    <span class="activity-type">${activity.type}</span>
                    <span class="activity-details">${activity.details}</span>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error loading activity:', error);
            activityList.innerHTML = '<p class="error">Failed to load activity</p>';
        }
    }

    async getRecentActivities(uid) {
        // Implement this method based on your activity tracking needs
        return [];
    }

    showMessage(message, type = 'info') {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message message-${type}`;
        messageDiv.textContent = message;
        
        this.accountModal.querySelector('.profile-section').prepend(messageDiv);
        setTimeout(() => messageDiv.remove(), 3000);
    }
}

// Initialize account manager
window.accountManager = new AccountManager();
