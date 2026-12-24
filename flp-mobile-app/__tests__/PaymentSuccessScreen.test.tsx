import { fireEvent, render, screen } from '@testing-library/react-native';
import type { CheckoutItem } from '../src/navigation/types';
import { PaymentSuccessScreen } from '../src/screens/checkout/PaymentSuccessScreen';
import { navigationStub, screenProps } from './helpers/api';

const course: CheckoutItem = {
  kind: 'course',
  courseId: 'course-1',
  slug: 'start-your-home-business',
  title: 'Start Your Home Business',
  pricePaise: 199900,
};

describe('PaymentSuccessScreen', () => {
  it('celebrates a course purchase and starts learning', async () => {
    const navigation = navigationStub();
    await render(<PaymentSuccessScreen {...screenProps(course, navigation)} />);

    expect(screen.getByText("You're enrolled!")).toBeOnTheScreen();
    expect(screen.getByText('₹1,999 paid')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Start learning' }));

    expect(navigation.replace).toHaveBeenCalledWith('CoursePlayer', { slug: course.slug });
  });

  it('says a free enrolment cost nothing', async () => {
    await render(<PaymentSuccessScreen {...screenProps({ ...course, pricePaise: 0 }, navigationStub())} />);

    expect(screen.getByText('Free enrolment')).toBeOnTheScreen();
  });

  it('opens a booked live class', async () => {
    const navigation = navigationStub();
    const live: CheckoutItem = { kind: 'live', liveClassId: 'live-1', title: 'Reels workshop', pricePaise: 49900 };
    await render(<PaymentSuccessScreen {...screenProps(live, navigation)} />);

    expect(screen.getByText("You're booked!")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'View class' }));

    expect(navigation.replace).toHaveBeenCalledWith('LiveClass', { id: 'live-1' });
  });
});
