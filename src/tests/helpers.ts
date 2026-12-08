/** Call `run` with 0, 1, … up to `count - 1`, in order. */
export const times = (count: number, run: (index: number) => void): void => {
  Array.from({ length: count }, (_, index) => index).forEach((index) => {
    run(index);
  });
};
