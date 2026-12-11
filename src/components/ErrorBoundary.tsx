import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'حدث خطأ غير متوقع في النظام.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMsg = 'حدث خطأ أثناء الاتصال بقاعدة البيانات أو معالجة العملية.';
      if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendlyMsg =
          'تعذر إتمام العملية بسبب صلاحيات الوصول. يرجى التأكد من تسجيل الدخول بحساب Google المعتمد.';
      }

      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="mx-auto w-12 h-12 rounded-lg bg-red-50 text-red-700 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 mb-2">
              تنبيه في تشغيل البرنامج
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              {friendlyMsg}
            </p>
            {this.state.errorMessage && (
              <p className="text-xs font-mono text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-2.5 mb-6 break-all" dir="ltr">
                {this.state.errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5132] text-white text-sm font-semibold hover:bg-[#0c4128] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
