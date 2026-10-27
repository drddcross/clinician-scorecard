// Cache-bust: v30 — use cached data on page nav, force refresh only on explicit actions
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { MsalProvider } from "@azure/msal-react";
import { msalInstance, msalInitPromise } from "./lib/msalConfig";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { UserProvider } from "@/lib/userContext";
import { MyCactsProvider } from "@/hooks/useMyCacts";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const queryClient = new QueryClient();

const renderApp = () => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <QueryClientProvider client={queryClient}>
      <MsalProvider instance={msalInstance}>
        <ErrorBoundary>
          <UserProvider>
            <MyCactsProvider>
              <TooltipProvider>
                <Toaster />
                <Sonner />
                <App />
              </TooltipProvider>
            </MyCactsProvider>
          </UserProvider>
        </ErrorBoundary>
      </MsalProvider>
    </QueryClientProvider>,
  );
};

msalInitPromise
  .then(() => {
    return msalInstance.handleRedirectPromise();
  })
  .then((response) => {
    if (response) {
      console.log("MSAL redirect handled successfully");
    }
    // ALWAYS ensure active account is set before rendering the app.
    if (!msalInstance.getActiveAccount()) {
      const accounts = msalInstance.getAllAccounts();
      if (accounts.length > 0) {
        msalInstance.setActiveAccount(accounts[0]);
        console.log("Active account set from cache:", accounts[0].username);
      }
    }
    renderApp();
  })
  .catch((err) => {
    console.error("MSAL initialization failed, rendering app anyway:", err);
    renderApp();
  });
