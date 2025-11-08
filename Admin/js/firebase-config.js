// Import everything from root config
import * as rootConfig from '../../js/firebase-config.js';

// Import just what we need for our local functions
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    signInWithPopup,
    doc,
    setDoc,
    getDoc
} from '../../js/firebase-config.js';

// Get Firebase instances from root config
const { auth, db, googleProvider } = rootConfig;

// Authentication functions
export async function signUp(email, password, name) {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const userRef = doc(db, 'users', userCredential.user.uid);
        try {
            await setDoc(userRef, {
                uid: userCredential.user.uid,
                email: email,
                name: name,
                role: 'user',
                createdAt: new Date().toISOString()
            });
        } catch (fsErr) {
            console.warn('Firestore write failed after signup:', fsErr);
            // Allow auth to succeed but warn caller
            return { success: true, user: userCredential.user, warning: 'firestore-write-failed' };
        }
        return { success: true, user: userCredential.user };
    } catch (error) {
        let errorMessage = 'An error occurred during signup.';
        if (error.code === 'auth/email-already-in-use') {
            errorMessage = 'This email is already registered. Please try logging in.';
        } else if (error.code === 'auth/weak-password') {
            errorMessage = 'Password should be at least 6 characters long.';
        } else if (error.code === 'auth/invalid-email') {
            errorMessage = 'Please enter a valid email address.';
        }
        return { success: false, error: errorMessage };
    }
}

export async function signIn(email, password) {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const userRef = doc(db, 'users', userCredential.user.uid);
        try {
            const userSnap = await getDoc(userRef);
            const userData = userSnap.exists() ? userSnap.data() : null;
            return { success: true, user: userCredential.user, userData };
        } catch (fsErr) {
            console.warn('Firestore read failed after signin:', fsErr);
            return { success: true, user: userCredential.user, userData: null, warning: 'firestore-read-failed' };
        }
    } catch (error) {
        let errorMessage = 'An error occurred during login.';
        if (error.code === 'auth/user-not-found') {
            errorMessage = 'No account found with this email. Please sign up.';
        } else if (error.code === 'auth/wrong-password') {
            errorMessage = 'Incorrect password. Please try again.';
        } else if (error.code === 'auth/invalid-credential') {
            errorMessage = 'Invalid email or password. Please try again.';
        }
        return { success: false, error: errorMessage };
    }
}

export async function logOut() {
    try {
        await signOut(auth);
        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// User role check
export async function checkUserRole(uid) {
    try {
        const userRef = doc(db, 'users', uid);
        try {
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) return userSnap.data().role;
            return null;
        } catch (fsErr) {
            console.warn('Failed to read user role:', fsErr);
            return null;
        }
    } catch (error) {
        console.error('Error checking user role:', error);
        return null;
    }
}

export async function signInWithGoogle() {
    try {
        const result = await signInWithPopup(auth, googleProvider);
        const userRef = doc(db, 'users', result.user.uid);
        try {
            const userSnap = await getDoc(userRef);
            if (!userSnap.exists()) {
                await setDoc(userRef, {
                    uid: result.user.uid,
                    email: result.user.email,
                    name: result.user.displayName,
                    role: 'user',
                    createdAt: new Date().toISOString()
                });
            }
            const fresh = await getDoc(userRef);
            const userData = fresh.exists() ? fresh.data() : null;
            return { success: true, user: result.user, userData };
        } catch (fsErr) {
            console.warn('Firestore user read/write failed after Google sign-in:', fsErr);
            return { success: true, user: result.user, userData: null, warning: 'firestore-permission' };
        }
    } catch (error) {
        let errorMessage = 'Google sign-in failed.';
        if (error.code === 'auth/popup-closed-by-user') {
            errorMessage = 'Sign-in popup was closed. Please try again.';
        }
        return { success: false, error: errorMessage };
    }
}

// Re-export everything from root config
export * from '../../js/firebase-config.js';