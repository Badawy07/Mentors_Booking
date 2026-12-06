import { buildCustomer, manageChildren, serviceConfig, services, startService } from './service.mjs';

const configs = services.map(serviceConfig);
const customer = configs[services.indexOf('customer')];
const children = manageChildren();
if (customer.env.CUSTOMER_HMR !== 'true') {
  process.exitCode = await children.run(buildCustomer(customer));
}
if (!children.stopping && !process.exitCode) {
  await Promise.all(services.map(async (service, index) => {
    try {
      const code = await children.run(startService(service, configs[index]));
      if (!children.stopping) process.exitCode = code || 1;
    } finally {
      children.stop();
    }
  }));
}
