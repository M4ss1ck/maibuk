import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { registerBackUpNavigator } from "@/lib/window/androidBack";

export function AndroidBackNavigator() {
  const navigate = useNavigate();
  useEffect(() => registerBackUpNavigator((to) => navigate(to, { replace: true })), [navigate]);
  return null;
}
