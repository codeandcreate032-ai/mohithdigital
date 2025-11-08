
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-app.js';
import {
    getAuth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup,
    setPersistence,
    browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-auth.js';
import { 
    getFirestore, 
    collection, 
    query,
    where,
    orderBy,
    limit,
    getDocs,
    getDoc, 
    setDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    serverTimestamp,
    onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-firestore.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/10.6.0/firebase-storage.js';

const firebaseConfig = {
    apiKey: "AIzaSyBH-ZPNC34WdtZrEEU9GQp5ioMQZIfPpY0",
    authDomain: "chromastream-d0466.firebaseapp.com",
    projectId: "chromastream-d0466",
    // storageBucket should be in the form '<project-id>.appspot.com'
    storageBucket: "chromastream-d0466.appspot.com",
    messagingSenderId: "947342292895",
    appId: "1:947342292895:web:ef48a49d10ed7b6d15efaa"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

// Export everything that other modules will need
export {
    app,
    auth,
    db,
    storage,
    googleProvider,
    // Firestore functions
    collection,
    query,
    where,
    orderBy,
    limit,
    getDocs,
    getDoc,
    setDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    serverTimestamp,
    onSnapshot,
    // Auth functions
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    signInWithPopup,
    GoogleAuthProvider
};

// Ensure auth persistence is local (keeps user signed in across tabs and browser restarts)
setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('Could not set auth persistence to local:', err);
});

// Log auth state changes for easier debugging during development
onAuthStateChanged(auth, (user) => {
    if (user) {
        console.log('[firebase-config] onAuthStateChanged: signed in as', user.uid, user.email);
    } else {
        console.log('[firebase-config] onAuthStateChanged: signed out');
    }
});

// Authentication functions
export async function signInWithGoogle() {
    try {
        const result = await signInWithPopup(auth, googleProvider);
        // Use the auth UID as the document ID to make security rules simpler and safer
        const userRef = doc(db, 'users', result.user.uid);
        try {
            const userSnap = await getDoc(userRef);
            if (!userSnap.exists()) {
                // First time Google sign-in, create user document with UID as key
                await setDoc(userRef, {
                    uid: result.user.uid,
                    email: result.user.email,
                    name: result.user.displayName,
                    role: 'user',
                    createdAt: new Date().toISOString(),
                    photoURL: result.user.photoURL
                });
            }

            const freshSnap = await getDoc(userRef);
            const userData = freshSnap.exists() ? freshSnap.data() : null;
            return { success: true, user: result.user, userData };
        } catch (fsError) {
            // If Firestore permission errors occur, allow auth to proceed but return null userData
            console.warn('Firestore user read/write failed after Google sign-in:', fsError);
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

export async function signUp(email, password, name) {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        // Create user document keyed by UID so security rules can restrict access by document path
        const userRef = doc(db, 'users', userCredential.user.uid);
        try {
            await setDoc(userRef, {
                uid: userCredential.user.uid,
                email: email,
                name: name,
                role: 'user',
                createdAt: new Date().toISOString()
            });
            return { success: true, user: userCredential.user };
        } catch (fsError) {
            // Firestore write failed (likely permission rules). The auth account was created — return success but warn caller
            console.warn('Failed to create firestore user doc after signup:', fsError);
            return { success: true, user: userCredential.user, userData: null, warning: 'firestore-write-failed' };
        }
    } catch (error) {
        return { success: false, error: error.message };
    }
}

export async function signIn(email, password) {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        // Read user document by UID (document id)
        const userRef = doc(db, 'users', userCredential.user.uid);
        try {
            const userSnap = await getDoc(userRef);
            const userData = userSnap.exists() ? userSnap.data() : null;
            return { success: true, user: userCredential.user, userData };
        } catch (fsError) {
            // Firestore permission/read failed — allow login to succeed but return null userData and a warning
            console.warn('Failed to read firestore user doc after signin:', fsError);
            return { success: true, user: userCredential.user, userData: null, warning: 'firestore-read-failed' };
        }
    } catch (error) {
        return { success: false, error: error.message };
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
        // Read user document by UID (document id)
        const userRef = doc(db, 'users', uid);
        try {
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
                return userSnap.data().role;
            }
            return null;
        } catch (fsError) {
            console.warn('Failed to read user role from Firestore:', fsError);
            return null;
        }
    } catch (error) {
        console.error('Error checking user role:', error);
        return null;
    }
}

// Profile management functions
export async function updateUserProfile(uid, profileData) {
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, profileData);
}

export async function getUserProfile(uid) {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    return userSnap.exists() ? userSnap.data() : null;
}