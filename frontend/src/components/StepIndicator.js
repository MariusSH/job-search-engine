import React from "react";

export default function StepIndicator({ steps, currentStep }) {
  const currentIndex = steps.findIndex((s) => s.id === currentStep);

  return (
    <div className="steps">
      {steps.map((step, i) => {
        const isActive = step.id === currentStep;
        const isCompleted = i < currentIndex;

        return (
          <div key={step.id} className={`step ${isActive ? "active" : ""} ${isCompleted ? "completed" : ""}`}>
            <div className="step-num">
              {isCompleted ? "✓" : i + 1}
            </div>
            <span className="step-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}
