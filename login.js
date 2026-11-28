/**
 * Month End - Login & Sign Up Logic
 */
import { supabase, isConfigured } from "./supabase.js";

const elements = {
  form: document.getElementById("authForm"),
  emailInput: document.getElementById("authEmail"),
  passwordInput: document.getElementById("authPassword"),
  submitBtn: document.getElementById("authSubmitBtn"),
  toggleBtn: document.getElementById("authToggleBtn"),
  guestBtn: document.getElementById("guestBtn"),
  title: document.getElementById("authTitle"),
  subtitle: document.getElementById("authSubtitle"),
  errorMessage: document.getElementById("authErrorMessage"),
  toast: document.getElementById("toastNotification")
};

let isSignUpMode = false;

function showError(msg) {
  if (!elements.errorMessage) return;
  elements.errorMessage.textContent = msg;
  elements.errorMessage.style.display = "block";
}

function clearError() {
  if (!elements.errorMessage) return;
  elements.errorMessage.textContent = "";
  elements.errorMessage.style.display = "none";
}

function showToast(msg) {
  if (!elements.toast) return;
  elements.toast.textContent = msg;
  elements.toast.classList.add("show");
  setTimeout(() => elements.toast.classList.remove("show"), 3000);
}

function setMode(signUp) {
  isSignUpMode = signUp;
  clearError();
  if (isSignUpMode) {
    elements.title.textContent = "Create an account";
    elements.subtitle.textContent = "Sign up to track and sync your expenses.";
    elements.submitBtn.textContent = "Create Account";
    elements.toggleBtn.textContent = "Already have an account? Sign in";
    elements.passwordInput.setAttribute("autocomplete", "new-password");
  } else {
    elements.title.textContent = "Sign in to your account";
    elements.subtitle.textContent = "Track and manage your monthly expenditures.";
    elements.submitBtn.textContent = "Sign In";
    elements.toggleBtn.textContent = "Don't have an account? Sign up";
    elements.passwordInput.setAttribute("autocomplete", "current-password");
  }
}

async function checkExistingSession() {
  if (!supabase || !isConfigured) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      window.location.replace("index.html");
    }
  } catch (err) {
    console.warn("Could not check session:", err);
  }
}

async function handleSubmit(event) {
  event.preventDefault();
  clearError();

  const email = elements.emailInput.value.trim();
  const password = elements.passwordInput.value.trim();

  if (!email || !password) {
    showError("Please enter both email and password.");
    return;
  }

  if (password.length < 6) {
    showError("Password must be at least 6 characters.");
    return;
  }

  if (!supabase || !isConfigured) {
    showError("Supabase credentials are not configured or invalid in supabase.js.");
    return;
  }

  elements.submitBtn.disabled = true;
  elements.submitBtn.textContent = isSignUpMode ? "Creating Account..." : "Signing In...";

  try {
    if (isSignUpMode) {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) throw error;

      if (data.session) {
        localStorage.removeItem("month_end_guest_mode");
        window.location.replace("index.html");
      } else {
        // Confirmation email required
        showToast("Account created! Check your email to confirm registration.");
        setMode(false);
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      if (data.session) {
        localStorage.removeItem("month_end_guest_mode");
        window.location.replace("index.html");
      }
    }
  } catch (err) {
    console.error("Auth error:", err);
    let msg = err.message || "An error occurred during authentication.";
    if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
      msg = "Could not reach Supabase server. Please verify your internet connection or check if your Supabase project is active/unpaused in your dashboard.";
    }
    showError(msg);
  } finally {
    elements.submitBtn.disabled = false;
    elements.submitBtn.textContent = isSignUpMode ? "Create Account" : "Sign In";
  }
}

function handleGuestMode() {
  localStorage.setItem("month_end_guest_mode", "true");
  window.location.replace("index.html");
}

function init() {
  checkExistingSession();

  if (elements.form) {
    elements.form.addEventListener("submit", handleSubmit);
  }

  if (elements.toggleBtn) {
    elements.toggleBtn.addEventListener("click", () => setMode(!isSignUpMode));
  }

  if (elements.guestBtn) {
    elements.guestBtn.addEventListener("click", handleGuestMode);
  }
}

document.addEventListener("DOMContentLoaded", init);
