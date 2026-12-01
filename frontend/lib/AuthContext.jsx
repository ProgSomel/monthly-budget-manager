"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./api";
import { getToken, setToken, clearToken, onAuthChanged } from "./auth-storage";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { user: me } = await api.me();
      setUser(me);
    } catch {
      // api.js already cleared an invalid/expired token on 401
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
    // Picks up logout (or a cleared token from a failed request) immediately,
    // including cross-tab via the native "storage" event.
    const offCustom = onAuthChanged(loadUser);
    window.addEventListener("storage", loadUser);
    return () => {
      offCustom();
      window.removeEventListener("storage", loadUser);
    };
  }, [loadUser]);

  const login = useCallback(async (email, password) => {
    const { token, user: loggedInUser } = await api.login(email, password);
    setToken(token);
    setUser(loggedInUser);
  }, []);

  const register = useCallback(async (email, password) => {
    const { token, user: newUser } = await api.register(email, password);
    setToken(token);
    setUser(newUser);
  }, []);

  // Sets a new password with the emailed code, then signs the user in.
  const resetPassword = useCallback(async (email, code, password) => {
    const { token, user: u } = await api.resetPassword(email, code, password);
    setToken(token);
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, resetPassword, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
