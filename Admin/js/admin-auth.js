import { signIn, auth, checkUserRole } from '../../js/firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('adminLoginForm');
    
    loginForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;
        
        try {
            const result = await signIn(email, password);
            if (result.success) {
                const role = await checkUserRole(result.user.uid);
                if (role === 'admin') {
                    window.location.href = 'dashboard.html';
                } else {
                    alert('Access denied. Admin privileges required.');
                }
            } else {
                alert(result.error);
            }
        } catch (error) {
            alert('Login failed: ' + error.message);
        }
    });

    // Check if user is already logged in
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            const role = await checkUserRole(user.uid);
            if (role === 'admin') {
                if (!window.location.pathname.includes('dashboard.html')) {
                    window.location.href = 'dashboard.html';
                }
            }
        }
    });
});