import React, { useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Building2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  HardDrive,
  LogIn,
  QrCode,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { signInWithGoogle } from '../firebase';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  isAuthenticated?: boolean;
  onEnterWorkspace?: () => void;
  onEnterLocalMode?: () => void;
}

export const AuthGate: React.FC<Props> = ({
  isAuthenticated = false,
  onEnterWorkspace,
  onEnterLocalMode,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    if (isAuthenticated && onEnterWorkspace) {
      onEnterWorkspace();
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else {
        setErrorMsg('تعذر تسجيل الدخول حالياً. يرجى المحاولة مرة أخرى.');
      }
      setLoading(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#F8F9FA] text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/src/assets/images/school_crest_emblem_1797013795113.jpg"
              alt="شعار المؤسسة"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-md object-contain border border-slate-200 bg-white"
            />
            <span className="text-base sm:text-lg font-extrabold text-slate-900 whitespace-nowrap">
              المطعم المدرسي للثانويات
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600">
            <a href="#features" className="hover:text-[#0F5132] transition-colors whitespace-nowrap">
              المميزات الأساسية
            </a>
            <a href="#workflow" className="hover:text-[#0F5132] transition-colors whitespace-nowrap">
              آلية العمل اليومية
            </a>
            <a href="#sharing" className="hover:text-[#0F5132] transition-colors whitespace-nowrap">
              المشاركة والأسئلة الشائعة
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            {onEnterLocalMode && !isAuthenticated && (
              <button
                type="button"
                onClick={onEnterLocalMode}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs sm:text-sm font-bold hover:bg-[#0c4128] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-4 h-4" />
                <span>البدء بدون حساب</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={handleLogin}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isAuthenticated || !onEnterLocalMode
                  ? 'bg-[#0F5132] text-white hover:bg-[#0c4128]'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isAuthenticated ? (
                <>
                  <span>العودة إلى لوحة التسيير</span>
                  <ArrowLeft className="w-4 h-4" />
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>{loading ? 'جاري الدخول...' : 'حساب Google'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-bold text-[#0F5132] tracking-wide">
                بوابة مشرف التربية لتسيير النظام نصف الداخلي والداخلي
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight [text-wrap:balance]">
                تسيير رقمي دقيق للمطعم المدرسي من الرقمنة إلى تقرير المقتصدية
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                منظومة عملية مخصصة لمشرفي التربية في الثانويات الجزائرية: تصفية تلقائية للمستفيدين، توليد بطاقات QR بالصور، مراقبة الدخول بالكاميرا أو جهاز الماسح، ورصد الغياب المتكرر دون تعقيد.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {onEnterLocalMode && !isAuthenticated && (
                <button
                  type="button"
                  onClick={onEnterLocalMode}
                  className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#0F5132] text-white text-sm font-bold hover:bg-[#0c4128] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HardDrive className="w-4 h-4" />
                  <span>البدء مباشرة بدون حساب أو نت</span>
                </button>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleLogin}
                className={`inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl text-sm font-bold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap ${
                  isAuthenticated || !onEnterLocalMode
                    ? 'bg-[#0F5132] text-white hover:bg-[#0c4128]'
                    : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {isAuthenticated ? (
                  <>
                    <span>متابعة العمل في الثانوية</span>
                    <ArrowLeft className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4 text-[#0F5132]" />
                    <span>{loading ? 'جاري تسجيل الدخول...' : 'الدخول بحساب Google (حفظ سحابي)'}</span>
                  </>
                )}
              </button>

              <PWAInstallButton variant="primary" label="تثبيت التطبيق" />
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              اضغط «البدء مباشرة بدون حساب أو نت» لاستعمال البرنامج فوراً على هذا الجهاز وتثبيته، أو اختر حساب Google إذا أردت المزامنة السحابية.
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
              <img
                src="/src/assets/images/canteen_login_banner_1797013796556.jpg"
                alt="قاعة المطعم المدرسي في الثانوية"
                referrerPolicy="no-referrer"
                className="w-full h-72 sm:h-96 object-cover"
              />
            </div>
          </div>
        </section>

        <section id="features" className="bg-white border-y border-slate-200 py-14 px-6">
          <div className="max-w-6xl mx-auto space-y-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold text-slate-900">
                كل ما يحتاجه مشرف التربية والمقتصدية في مكان واحد
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                أدوات مصممة وفق الواقع الميداني داخل الثانويات الجزائرية لضبط الحصص وتقليص التبذير الغذائي.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <FileSpreadsheet className="w-5 h-5 text-[#0F5132]" />
                <h3 className="text-sm font-bold text-slate-900">
                  سحب من الرقمنة وملفات Excel
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  أداة مفضلة تسحب جداول التلاميذ من أرضية الرقمنة بالكامل وتصفّي تلقائياً النصف داخلي والداخلي مع استبعاد الخارجي.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <CreditCard className="w-5 h-5 text-[#0F5132]" />
                <h3 className="text-sm font-bold text-slate-900">
                  بطاقات QR وباركود بالصور
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  توليد فوري لبطاقات الإطعام بصور التلاميذ جاهزة للطباعة A4، مع تجميد الاستفادة وإعادة إصدار البطاقة المفقودة.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <QrCode className="w-5 h-5 text-[#0F5132]" />
                <h3 className="text-sm font-bold text-slate-900">
                  مسح ذكي ومنع إعادة الوجبة
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  يعمل بالكاميرا أو جهاز الماسح (USB / Bluetooth) مع تنبيه صوتي فوري عند محاولة أخذ الوجبة مرتين أو بطاقة ملغاة.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <WifiOff className="w-5 h-5 text-[#0F5132]" />
                <h3 className="text-sm font-bold text-slate-900">
                  استمرارية العمل بدون إنترنت
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  عند انقطاع الشبكة داخل قاعة الإطعام، تُحفظ عمليات المسح محلياً وتتم مزامنتها تلقائياً بمجرد عودة الاتصال.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <BellRing className="w-5 h-5 text-amber-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  إشعارات الغياب (+3 وجبات)
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  رصد آلي للتلاميذ المتغيبين أكثر من الحد المحدد مع طباعة إشعار إداري رسمي موجه لولي الأمر في ورقة A4.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8F9FA] border border-slate-200/90 space-y-2">
                <FileText className="w-5 h-5 text-[#0F5132]" />
                <h3 className="text-sm font-bold text-slate-900">
                  التقرير اليومي وكشف المقتصدية
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  تقرير مشرف التربية اليومي شامل لوجبات الأساتذة والضيوف، بالإضافة إلى كشف أسبوعي وشهري بصيغة Excel للمسير المالي.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="workflow" className="max-w-6xl mx-auto px-6 py-14 space-y-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold text-slate-900">
              مراحل تشغيل البرنامج في أي ثانوية
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">
              يمكن مشاركة رابط البرنامج مع أي مشرف تربية ليبدأ فوراً ببيانات مؤسسته الخاصة.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              {
                num: '01',
                title: 'إدخال معلومات المؤسسة',
                body: 'عند أول دخول، يُطلب إدخال الولاية، اسم الثانوية، السنة الدراسية، المشرف، والنظام (نصف داخلي / داخلي / كلاهما).',
              },
              {
                num: '02',
                title: 'استيراد التلاميذ وتصفيتهم',
                body: 'سحب القوائم من الرقمنة أو Excel مع استبعاد التلاميذ الخارجيين تلقائياً وربط الصور الجماعي أو الفردي.',
              },
              {
                num: '03',
                title: 'طبع البطاقات والمسح اليومي',
                body: 'طبع بطاقات A4 وتمريرها أمام الكاميرا أو الماسح الضوئي يومياً لرصد الحاضرين وإغلاق الغياب بنقرة واحدة.',
              },
              {
                num: '04',
                title: 'التقارير والكشف الشهري',
                body: 'إضافة وجبات الأساتذة المناوبين، طبع التقرير اليومي للمستشار والمقتصد، وتصدير الكشف الشهري Excel.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
              >
                <span className="text-xs font-mono font-bold text-[#0F5132]">
                  {step.num}
                </span>
                <h3 className="text-sm font-bold text-slate-900">{step.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="sharing" className="bg-white border-t border-slate-200 py-14 px-6">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0F5132]">
                <Building2 className="w-4 h-4" />
                <span>جاهز للمشاركة بين المؤسسات</span>
              </div>
              <h2 className="text-2xl font-extrabold text-slate-900">
                أسئلة شائعة حول الاستعمال والمشاركة
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                كل مستخدم يسجل دخوله بحساب Google يحصل على قاعدة بيانات معزولة تماماً لثانويته، ولا تتداخل قوائم التلاميذ بين ثانوية وأخرى.
              </p>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="p-4 rounded-xl bg-[#F8F9FA] border border-slate-200 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0F5132] shrink-0" />
                  هل تظهر بيانات ثانويتي لباقي المشرفين إذا شاركت البرنامج؟
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  لا، كل مشرف يستخدم البرنامج إما بحسابه السحابي المستقل أو بالوضع المحلي على جهازه الخاص، وتفتح له بوابة «إعداد معلومات المؤسسة» أولاً ليبدأ بصفحة بيضاء تخص ثانويته فقط.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#F8F9FA] border border-slate-200 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900">
                  ماذا يحدث لصور التلاميذ عند تغيير الحاسوب؟
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  تحفظ الصور محلياً على الجهاز لتسريع العرض والطباعة، ويمكنك تصدير «نسخة احتياطية للصور» بملف واحد واستعادتها على أي حاسوب آخر داخل المؤسسة.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#F8F9FA] border border-slate-200 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900">
                  هل يعمل جهاز الماسح الضوئي مع حاسوب بلغة فرنسية (AZERTY)؟
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  نعم، يتكفل البرنامج تلقائياً بتحويل رموز لوحة المفاتيح الفرنسية إلى أرقام صحيحة دون الحاجة لتبديل لغة الويندوز أثناء المسح.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-900 text-slate-300 px-6 py-6 text-xs">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="font-semibold text-white">
            نظام تسيير المطعم المدرسي للتعليم الثانوي — فضاء مشرف التربية
          </p>
          <p className="text-slate-400">
            إعداد المؤسسة · استيراد الرقمنة · بطاقات QR · كشف المقتصدية
          </p>
        </div>
      </footer>
    </div>
  );
};
