import { create } from "zustand";

interface JobsState {
  jobIds: string[];
  addJob: (jobId: string) => void;
  removeJob: (jobId: string) => void;
}

export const useJobsStore = create<JobsState>((set) => ({
  jobIds: [],
  addJob: (jobId) =>
    set((state) =>
      state.jobIds.includes(jobId)
        ? state
        : { jobIds: [jobId, ...state.jobIds] }
    ),
  removeJob: (jobId) =>
    set((state) => ({
      jobIds: state.jobIds.filter((id) => id !== jobId),
    })),
}));
