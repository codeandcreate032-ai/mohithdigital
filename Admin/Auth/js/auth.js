import { signUp, signIn, signInWithGoogle, auth, checkUserRole } from '../js/firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';

document.addEventListener('DOMContentLoaded', () => {
    const tabs = document.querySelectorAll('.tab');
    const forms = {
        login: document.getElementById('loginForm'),
        signup: document.getElementById('signupForm')
    };

    // Tab switching
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const targetForm = tab.getAttribute('data-tab');
            
            // Update tabs
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            
            // Update forms
            Object.values(forms).forEach(form => form.classList.remove('active'));
            forms[targetForm].classList.add('active');

            // Clear messages
            document.getElementById('loginMessage').className = 'message';
            document.getElementById('loginMessage').textContent = '';
            document.getElementById('signupMessage').className = 'message';
            document.getElementById('signupMessage').textContent = '';
        });
    });

    // Google Sign In buttons
    ['googleLogin', 'googleSignup'].forEach(btnId => {
        document.getElementById(btnId).addEventListener('click', async () => {
            try {
                const result = await signInWithGoogle();
                if (result.success) {
                    const role = await checkUserRole(result.user.uid);
                    if (role === 'admin') {
                        showMessage('login', 'Login successful! Redirecting...', 'success');
                        window.location.href = '../dashboard.html';
                    } else {
                        showMessage('login', 'Access denied. Admin privileges required.', 'error');
                    }
                } else {
                    showMessage('login', result.error, 'error');
                }
            } catch (error) {
                showMessage('login', 'Google sign-in failed. Please try again.', 'error');
            }
        });
    });

    // Login form submission
    forms.login.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;
        const loading = document.getElementById('loginLoading');
        
        try {
            loading.classList.add('active');
            const result = await signIn(email, password);
            if (result.success) {
                const role = await checkUserRole(result.user.uid);
                if (role === 'admin') {
                    showMessage('login', 'Login successful! Redirecting...', 'success');
                    window.location.href = '../dashboard.html';
                } else {
                    showMessage('login', 'Access denied. Admin privileges required.', 'error');
                }
            } else {
                showMessage('login', result.error, 'error');
            }
        } catch (error) {
            showMessage('login', 'Login failed: ' + error.message, 'error');
        } finally {
            loading.classList.remove('active');
        }
    });

    // Signup form submission
    forms.signup.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const name = document.getElementById('signupName').value;
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('signupConfirmPassword').value;
        const messageElement = document.getElementById('signupMessage');

        if (password !== confirmPassword) {
            showMessage('signup', 'Passwords do not match', 'error');
            return;
        }

        try {
            loading.classList.add('active');
            const result = await signUp(email, password, name);
            if (result.success) {
                showMessage('signup', 'Account created successfully! Please log in.', 'success');
                // Switch to login tab after successful signup
                setTimeout(() => {
                    document.querySelector('[data-tab="login"]').click();
                    forms.signup.reset();
                }, 2000);
                
                // Switch to login tab
                tabs[0].click();
            } else {
                messageElement.textContent = result.error;
                messageElement.className = 'error-message';
            }
        } catch (error) {
            messageElement.textContent = 'Sign up failed: ' + error.message;
            messageElement.className = 'error-message';
        }
    });

    // Check if user is already logged in
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            const role = await checkUserRole(user.uid);
            if (role === 'admin') {
                window.location.href = '../admin-dashboard.html';
            }
        }
    });
});

function showMessage(formType, message, type) {
    const messageElement = document.getElementById(`${formType}Message`);
    messageElement.textContent = message;
    messageElement.className = `message ${type}`;
}