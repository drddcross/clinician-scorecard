import { useMsal } from "@azure/msal-react";
import { loginRequest } from "@/lib/msalConfig";
import { useUser } from "@/lib/userContext";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AlertCircle, Copy, ExternalLink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useState, useEffect } from "react";
// Cache-bust: v17 — simplified SP data column detection

const Login = () => {
  const { instance, inProgress } = useMsal();
  const { error, isLoading } = useUser();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      // loginRedirect navigates away from the page; no popup needed.
      await instance.loginRedirect(loginRequest);
    } catch (e: any) {
      console.error("Login error:", e);
      setLoginError(
        e?.errorMessage || e?.message || "Sign-in failed. Please try again.",
      );
      setIsLoggingIn(false);
    }
  };

  const displayError = loginError || error;

  // If MSAL is handling a redirect or still starting up, show a loading state
  // to prevent the login form from flashing and causing a redirect loop.
  // BUT: if it's stuck for too long (e.g. a broken logout left inProgress
  // hanging), show the sign-in button + a "stuck? reset" recovery option so
  // the user isn't trapped on a spinner forever.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (inProgress === "none") {
      setStuck(false);
      return;
    }
    const t = setTimeout(() => setStuck(true), 8000);
    return () => clearTimeout(t);
  }, [inProgress]);

  if (inProgress !== "none" && !stuck) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">
            {inProgress === "handleRedirect"
              ? "Completing sign in..."
              : "Loading..."}
          </p>
        </div>
      </div>
    );
  }

  const copyError = () => {
    if (displayError) {
      navigator.clipboard.writeText(displayError);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm shadow-sm border-border bg-card rounded-lg">
        <CardHeader className="flex flex-col space-y-1.5 p-6 text-center pb-2">
          <div className="flex justify-center mb-6">
            <img
              src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
              alt="CACTS Counseling Logo"
              className="h-16 w-auto object-contain"
            />
          </div>
          <CardTitle className="tracking-tight text-xl font-bold">
            Login Required
          </CardTitle>
          <CardDescription className="text-muted-foreground text-sm mt-1">
            Please sign in with your CACTS Counseling Microsoft account to
            access your scorecard.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 pt-0 flex flex-col gap-4 mt-4">
          {displayError && (
            <Alert variant="destructive" className="flex flex-col space-y-2">
              <div className="flex items-start">
                <AlertCircle className="h-4 w-4 mt-0.5 mr-2 shrink-0" />
                <div>
                  <AlertTitle>Sign-In Error</AlertTitle>
                  <AlertDescription className="break-words text-sm mt-1">
                    {displayError}
                  </AlertDescription>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyError}
                  className="flex-1 bg-destructive/10 hover:bg-destructive/20 border-destructive/20 text-destructive"
                >
                  <Copy className="h-4 w-4 mr-2" />
                  Copy Error
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(window.location.href, "_blank")}
                  className="flex-1"
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Open in New Tab
                </Button>
              </div>
            </Alert>
          )}

          {stuck && inProgress !== "none" && (
            <Alert className="border-amber-500/40 bg-amber-500/10">
              <div className="flex items-start">
                <AlertCircle className="h-4 w-4 mt-0.5 mr-2 shrink-0 text-amber-600" />
                <div>
                  <AlertTitle className="text-amber-900 dark:text-amber-200">
                    Sign-in seems stuck
                  </AlertTitle>
                  <AlertDescription className="text-sm mt-1 text-amber-900 dark:text-amber-200">
                    A previous sign-out may have left the session in an
                    incomplete state. Try signing in below, or reset the session
                    cache.
                  </AlertDescription>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 w-full border-amber-500/40 hover:bg-amber-500/20 text-amber-900 dark:text-amber-200"
                onClick={() => {
                  // Clear stuck MSAL interaction state and reload cleanly.
                  for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith("msal.")) localStorage.removeItem(k);
                  }
                  sessionStorage.clear();
                  window.location.reload();
                }}
              >
                Reset Session & Reload
              </Button>
            </Alert>
          )}

          <Button
            className="w-full h-10 text-sm font-medium transition-opacity"
            onClick={handleLogin}
            disabled={isLoggingIn || isLoading}
          >
            {isLoggingIn || isLoading
              ? "Signing in..."
              : "Sign in with Microsoft"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;
