import mongoose from 'mongoose';

const budgetPlanSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    budgetINR: { type: Number, required: true },
    algorithmUsed: { type: String, default: 'DYNAMIC_PROGRAMMING_MCKP' },
    selectedAllocations: [{ type: mongoose.Schema.Types.Mixed }],
    totalCostINR: { type: Number, required: true },
    remainingBudgetINR: { type: Number, required: true },
    estimatedRelativeBenefit: { type: Number, required: true },
    benefitUncertaintyRange: { type: [Number], default: [] },
    baselineComparisons: {
      highestRiskFirst: { type: mongoose.Schema.Types.Mixed, default: {} },
      lowestCostFirst: { type: mongoose.Schema.Types.Mixed, default: {} },
      greedyBenefitPerCost: { type: mongoose.Schema.Types.Mixed, default: {} },
      dynamicProgrammingOptimal: { type: mongoose.Schema.Types.Mixed, default: {} }
    },
    assumptionNotice: {
      type: String,
      default: 'Costs and relative safety benefits use illustrative planning ranges from country-pack configuration; detailed BOQ and SOR rates are required before procurement.'
    }
  },
  { timestamps: true }
);

export const BudgetPlan =
  mongoose.models.BudgetPlan || mongoose.model('BudgetPlan', budgetPlanSchema);
