const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
export default {
  agentRules:false,
  experimental:{cpus:2,agentUpgrade:false},
  async rewrites(){return [
    {source:'/socket.io',destination:api+'/socket.io'},
    {source:'/api/:path*',destination:api+'/api/:path*'},
    {source:'/socket.io/:path*',destination:api+'/socket.io/:path*'}
  ];},
};
