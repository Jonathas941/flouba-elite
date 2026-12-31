import React from 'react';

const UserNotRegisteredError = () => {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#141012] px-6">
      <div className="max-w-md w-full p-8 rounded-2xl" style={{ background: "rgba(20,16,18,0.95)", border: "1px solid rgba(245,197,66,0.15)" }}>
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-full" style={{ background: "rgba(244,96,111,0.10)" }}>
            <svg className="w-8 h-8 text-[#F4606F]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-heading font-black text-white mb-4 tracking-wider">ACCESS RESTRICTED</h1>
          <p className="text-sm text-white/60 mb-8 leading-relaxed">
            You are not registered to use this application. Please contact the app administrator to request access.
          </p>
          <div className="p-4 rounded-xl text-sm text-white/60" style={{ background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <p>If you believe this is an error, you can:</p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>Verify you are logged in with the correct account</li>
              <li>Contact the app administrator for access</li>
              <li>Try logging out and back in again</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserNotRegisteredError;