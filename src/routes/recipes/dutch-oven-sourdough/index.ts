import type { RequestHandler } from '@builder.io/qwik-city';

export const onRequest: RequestHandler = ({ url, redirect }) => {
  const destination = new URL('/recipes/toaster-sourdough/', url);
  destination.search = url.search;
  destination.searchParams.set('bake', 'dutch-oven');
  destination.searchParams.set('flour', '25-www');
  throw redirect(301, destination.pathname + destination.search);
};
